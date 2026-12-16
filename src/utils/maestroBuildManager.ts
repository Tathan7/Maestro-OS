import type {
  ComptaState,
  CopilotPersonaId,
  CustomSphereModule,
  LangCode,
  MaestroLearningMemory,
  Pole,
  ProjectData,
  SpatialEdge,
  StudyDataset,
  SubSphere,
} from '../types/maestro';
import type { AppThemeKey } from './themes';
import { repairMojibake } from './fileExtractor';
import { sanitizeLearningMemory, sanitizeMemoryConcept } from './learningMemory';
import { safeJsonParse } from './safeJson';
import { countAllSubSpheres } from './spatialGraph';

export const SDK_STORAGE_PREFIX = 'maestro_sdk_store_v1:';
export const COPILOT_PERSONA_STORAGE_KEY = 'maestro_copilot_custom_instructions_v1';

export interface MaestroBuildMetadata {
  name: string;
  author: string;
  description: string;
  createdAt: string;
  theme: AppThemeKey;
}

export interface MaestroBuildCopilotPersona {
  activePersona: CopilotPersonaId;
  customInstructions: string;
}

export interface MaestroBuildPersonalData {
  comptaState?: ComptaState;
  studyData?: StudyDataset;
  learningMemory?: MaestroLearningMemory;
}

export interface MaestroBuildCartridge {
  schemaVersion: '1.0';
  kind: 'maestro_build_cartridge';
  metadata: MaestroBuildMetadata;
  spatial: {
    title: string;
    domain?: string;
    workspaceProfile?: ProjectData['workspaceProfile'];
    projectMeta?: ProjectData['projectMeta'];
    isComptaMode: boolean;
    isStudyMode?: boolean;
    poles: Pole[];
    edges: SpatialEdge[];
  };
  sdkStorage: Record<string, string>;
  copilotPersona: MaestroBuildCopilotPersona;
  personalData?: MaestroBuildPersonalData;
}

export interface BuildIdentitySummary {
  name: string;
  author: string;
  description: string;
  createdAt: string;
  theme: AppThemeKey;
  schemaVersion: string;
  poleCount: number;
  subSphereCount: number;
  totalSphereCount: number;
  customModuleCount: number;
  edgeCount: number;
  sdkKeyCount: number;
  hasPersonalData: boolean;
}

export type MaestroBuildValidationResult =
  | {
      valid: true;
      cartridge: MaestroBuildCartridge;
      summary: BuildIdentitySummary;
    }
  | {
      valid: false;
      errorCode: 'SYNTAX' | 'SCHEMA' | 'SPATIAL';
      errorMessage: string;
    };

export function loadCopilotCustomInstructions(): string {
  try {
    return localStorage.getItem(COPILOT_PERSONA_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveCopilotCustomInstructions(instructions: string): void {
  try {
    const clean = instructions.trim();
    if (clean) {
      localStorage.setItem(COPILOT_PERSONA_STORAGE_KEY, clean.slice(0, 4000));
    } else {
      localStorage.removeItem(COPILOT_PERSONA_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function collectSdkStorageSnapshot(): Record<string, string> {
  const snapshot: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(SDK_STORAGE_PREFIX)) continue;
      const val = localStorage.getItem(key);
      if (typeof val === 'string') {
        snapshot[key.slice(SDK_STORAGE_PREFIX.length)] = val;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return snapshot;
}

export function restoreSdkStorageSnapshot(
  sdkStorage: Record<string, string>,
  mode: 'replace' | 'merge',
  moduleIdRemap?: Map<string, string>
): void {
  try {
    if (mode === 'replace') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith(SDK_STORAGE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    }

    for (const [rawKey, rawVal] of Object.entries(sdkStorage || {})) {
      if (!rawKey || typeof rawVal !== 'string') continue;
      let targetKey = rawKey;
      if (moduleIdRemap && moduleIdRemap.size > 0) {
        const sepIdx = rawKey.indexOf(':');
        if (sepIdx > 0) {
          const oldModId = rawKey.slice(0, sepIdx);
          const mappedModId = moduleIdRemap.get(oldModId);
          if (mappedModId) {
            targetKey = `${mappedModId}:${rawKey.slice(sepIdx + 1)}`;
          }
        }
      }
      const fullKey = `${SDK_STORAGE_PREFIX}${targetKey}`;
      if (mode === 'merge' && localStorage.getItem(fullKey) !== null) {
        continue;
      }
      localStorage.setItem(fullKey, rawVal);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function isThemeKey(raw: unknown): raw is AppThemeKey {
  return raw === 'white' || raw === 'red' || raw === 'green' || raw === 'purple';
}

function sanitizeCustomModule(raw: unknown): CustomSphereModule | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const m = raw as Record<string, unknown>;
  if (typeof m.code !== 'string') return undefined;
  return {
    id:
      typeof m.id === 'string' && m.id.trim()
        ? m.id.trim()
        : `mod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name:
      typeof m.name === 'string' && m.name.trim()
        ? m.name.trim().slice(0, 120)
        : 'Custom Module',
    themeKey: isThemeKey(m.themeKey) ? m.themeKey : 'purple',
    accentColor:
      typeof m.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(m.accentColor)
        ? m.accentColor
        : '#a855f7',
    mode: m.mode === 'react' ? 'react' : 'html',
    code: m.code,
    promptOrigin:
      typeof m.promptOrigin === 'string' ? m.promptOrigin.slice(0, 800) : undefined,
    createdAt:
      typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
    updatedAt:
      typeof m.updatedAt === 'string' ? m.updatedAt : new Date().toISOString(),
  };
}

function sanitizeSubSpheres(
  rawList: unknown,
  prefix: string,
  depth = 0
): SubSphere[] {
  if (!Array.isArray(rawList) || depth > 10) return [];
  const out: SubSphere[] = [];
  rawList.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const s = item as Partial<SubSphere>;
    if (typeof s.name !== 'string' || !s.name.trim()) return;
    out.push({
      id:
        typeof s.id === 'string' && s.id.trim()
          ? s.id.trim()
          : `sub_${prefix}_${idx}`,
      name: s.name.trim().slice(0, 140),
      description: typeof s.description === 'string' ? s.description : undefined,
      keywords: Array.isArray(s.keywords)
        ? s.keywords.filter((k): k is string => typeof k === 'string').slice(0, 14)
        : [],
      source: typeof s.source === 'string' ? s.source : 'Build .maestro',
      url: typeof s.url === 'string' ? s.url : '',
      status:
        s.status === 'verified' || s.status === 'warning' || s.status === 'empty'
          ? s.status
          : 'empty',
      file: typeof s.file === 'string' ? s.file : '',
      rawContent: typeof s.rawContent === 'string' ? s.rawContent : '',
      audit: s.audit && typeof s.audit === 'object' ? s.audit : null,
      comptaAction: s.comptaAction,
      studyModule: s.studyModule,
      customModule: sanitizeCustomModule(s.customModule),
      accentColor:
        typeof s.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(s.accentColor)
          ? s.accentColor
          : undefined,
      children: sanitizeSubSpheres(s.children, `${prefix}_${idx}`, depth + 1),
    });
  });
  return out;
}

function sanitizeEdges(rawEdges: unknown): SpatialEdge[] {
  if (!Array.isArray(rawEdges)) return [];
  const out: SpatialEdge[] = [];
  rawEdges.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const e = item as Partial<SpatialEdge>;
    if (
      typeof e.fromId !== 'string' ||
      !e.fromId.trim() ||
      typeof e.toId !== 'string' ||
      !e.toId.trim() ||
      e.fromId === e.toId
    ) {
      return;
    }
    out.push({
      id:
        typeof e.id === 'string' && e.id.trim()
          ? e.id.trim()
          : `edge_${idx + 1}`,
      fromId: e.fromId.trim(),
      toId: e.toId.trim(),
      label: typeof e.label === 'string' ? e.label.slice(0, 100) : undefined,
      kind:
        e.kind === 'financial' || e.kind === 'data' || e.kind === 'logical'
          ? e.kind
          : 'logical',
      color:
        typeof e.color === 'string' && /^#[0-9a-f]{6}$/i.test(e.color)
          ? e.color
          : undefined,
    });
  });
  return out;
}

function sanitizeStudy(rawStudy: StudyDataset | undefined): StudyDataset | undefined {
  if (!rawStudy || typeof rawStudy !== 'object') return undefined;
  const cleanText = (v: unknown) =>
    typeof v === 'string' ? repairMojibake(v).replace(/\uFFFD+/g, '') : '';
  return {
    ...rawStudy,
    subject: cleanText(rawStudy.subject),
    courseText: cleanText(rawStudy.courseText),
    generatedCourseContent: cleanText(rawStudy.generatedCourseContent),
    detectedThemes: Array.isArray(rawStudy.detectedThemes)
      ? rawStudy.detectedThemes.map(cleanText).filter(Boolean)
      : [],
    detectedChapters: Array.isArray(rawStudy.detectedChapters)
      ? rawStudy.detectedChapters.map(cleanText).filter(Boolean)
      : [],
    chapters: Array.isArray(rawStudy.chapters)
      ? rawStudy.chapters.map((ch) => ({
          ...ch,
          title: cleanText(ch.title),
          sourceDoc: cleanText(ch.sourceDoc),
          sourceExcerpt: cleanText(ch.sourceExcerpt),
          fullLesson: cleanText(ch.fullLesson),
          concepts: Array.isArray(ch.concepts)
            ? ch.concepts
                .map((c) => sanitizeMemoryConcept(c))
                .filter((c): c is string => Boolean(c))
            : [],
        }))
      : [],
    summaryBlocks: Array.isArray(rawStudy.summaryBlocks)
      ? rawStudy.summaryBlocks.map((b) => ({
          ...b,
          title: cleanText(b.title),
          content: cleanText(b.content),
          chapterTitle: b.chapterTitle ? cleanText(b.chapterTitle) : undefined,
        }))
      : [],
  };
}

function countCustomModulesInSubs(subs: SubSphere[]): number {
  let count = 0;
  for (const s of subs) {
    if (s.customModule) count += 1;
    if (s.children && s.children.length > 0) {
      count += countCustomModulesInSubs(s.children);
    }
  }
  return count;
}

export function summarizeBuildCartridge(
  cartridge: MaestroBuildCartridge
): BuildIdentitySummary {
  let subSphereCount = 0;
  let customModuleCount = 0;
  for (const pole of cartridge.spatial.poles) {
    if (pole.customModule) customModuleCount += 1;
    subSphereCount += countAllSubSpheres(pole.subSpheres).total;
    customModuleCount += countCustomModulesInSubs(pole.subSpheres);
  }
  const hasPersonalData = Boolean(
    cartridge.personalData &&
      (cartridge.personalData.comptaState ||
        cartridge.personalData.studyData ||
        cartridge.personalData.learningMemory)
  );
  return {
    name: cartridge.metadata.name,
    author: cartridge.metadata.author,
    description: cartridge.metadata.description,
    createdAt: cartridge.metadata.createdAt,
    theme: cartridge.metadata.theme,
    schemaVersion: cartridge.schemaVersion,
    poleCount: cartridge.spatial.poles.length,
    subSphereCount,
    totalSphereCount: cartridge.spatial.poles.length + subSphereCount,
    customModuleCount,
    edgeCount: cartridge.spatial.edges.length,
    sdkKeyCount: Object.keys(cartridge.sdkStorage || {}).length,
    hasPersonalData,
  };
}

function getLocalizedBuildError(
  code: 'SYNTAX' | 'SCHEMA' | 'SPATIAL',
  lang: LangCode
): string {
  const messages: Record<'SYNTAX' | 'SCHEMA' | 'SPATIAL', Record<LangCode, string>> = {
    SYNTAX: {
      fr: 'Fichier .maestro corrompu : structure JSON illisible.',
      en: 'Corrupted .maestro file: unreadable JSON structure.',
      zh: '.maestro 文件已损坏：无法解析 JSON 结构。',
    },
    SCHEMA: {
      fr: 'Version ou format .maestro incompatible (schemaVersion "1.0" requis).',
      en: 'Incompatible .maestro format or version (schemaVersion "1.0" required).',
      zh: '不兼容的 .maestro 版本或格式（需要 schemaVersion "1.0"）。',
    },
    SPATIAL: {
      fr: 'Fichier .maestro invalide : architecture spatiale (poles) manquante ou corrompue.',
      en: 'Invalid .maestro file: spatial architecture (poles) is missing or corrupted.',
      zh: '无效的 .maestro 文件：空间结构（poles）缺失或已损坏。',
    },
  };
  return messages[code][lang] || messages[code].fr;
}

function cloneSubTreeWithoutPersonal(subs: SubSphere[]): SubSphere[] {
  return subs.map((s) => ({
    ...s,
    children: s.children ? cloneSubTreeWithoutPersonal(s.children) : [],
  }));
}

export function createMaestroBuildCartridge(params: {
  projectData: ProjectData;
  themeKey: AppThemeKey;
  metadata: {
    name: string;
    author: string;
    description: string;
  };
  includePersonalData: boolean;
  comptaState?: ComptaState;
  learningMemory?: MaestroLearningMemory;
  copilotPersona?: MaestroBuildCopilotPersona;
}): MaestroBuildCartridge {
  const {
    projectData,
    themeKey,
    metadata,
    includePersonalData,
    comptaState,
    learningMemory,
    copilotPersona,
  } = params;

  const cleanPoles: Pole[] = projectData.poles.map((p) => ({
    id: p.id,
    name: p.name,
    role: p.role,
    studyModule: includePersonalData ? p.studyModule : undefined,
    customModule: p.customModule ? { ...p.customModule } : undefined,
    subSpheres: cloneSubTreeWithoutPersonal(p.subSpheres || []),
  }));

  const cleanEdges: SpatialEdge[] = (projectData.edges || []).map((e) => ({
    ...e,
  }));

  const activePersona: CopilotPersonaId =
    copilotPersona?.activePersona ||
    (themeKey === 'purple'
      ? 'study'
      : themeKey === 'green'
        ? 'compta'
        : themeKey === 'red'
          ? 'project'
          : 'nu');

  const cartridge: MaestroBuildCartridge = {
    schemaVersion: '1.0',
    kind: 'maestro_build_cartridge',
    metadata: {
      name: metadata.name.trim() || projectData.title || 'Maestro Build',
      author: metadata.author.trim() || 'MAESTRO Architect',
      description: metadata.description.trim(),
      createdAt: new Date().toISOString(),
      theme: themeKey,
    },
    spatial: {
      title: metadata.name.trim() || projectData.title || 'Maestro Universe',
      domain: projectData.domain,
      isComptaMode: includePersonalData ? Boolean(projectData.isComptaMode) : false,
      isStudyMode: includePersonalData ? Boolean(projectData.isStudyMode) : false,
      poles: cleanPoles,
      edges: cleanEdges,
    },
    sdkStorage: collectSdkStorageSnapshot(),
    copilotPersona: {
      activePersona,
      customInstructions:
        copilotPersona?.customInstructions?.trim() ||
        loadCopilotCustomInstructions(),
    },
  };

  if (includePersonalData) {
    cartridge.personalData = {
      ...(comptaState ? { comptaState: { ...comptaState } } : {}),
      ...(projectData.studyData ? { studyData: projectData.studyData } : {}),
      ...(learningMemory ? { learningMemory } : {}),
    };
  }

  return cartridge;
}

export function downloadMaestroBuildCartridge(cartridge: MaestroBuildCartridge): string {
  const slug =
    cartridge.metadata.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/(^-|-$)/g, '') || 'maestro-build';
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `${slug}-${dateStr}.maestro`;
  const blob = new Blob([JSON.stringify(cartridge, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function validateMaestroBuild(
  raw: unknown,
  lang: LangCode = 'fr'
): MaestroBuildValidationResult {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const parsed = safeJsonParse<unknown>(raw);
    if (!parsed.ok || !parsed.data) {
      return {
        valid: false,
        errorCode: 'SYNTAX',
        errorMessage: getLocalizedBuildError('SYNTAX', lang),
      };
    }
    obj = parsed.data;
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return {
      valid: false,
      errorCode: 'SCHEMA',
      errorMessage: getLocalizedBuildError('SCHEMA', lang),
    };
  }

  const record = obj as Record<string, unknown>;

  // Support both strict schemaVersion "1.0" cartridge AND upgrade maestro_universe_v2 backups
  const isV1Cartridge = record.schemaVersion === '1.0';
  const isLegacyEnvelope =
    !record.schemaVersion &&
    (record.schema === 'maestro_universe_v2' || record.schema === 'maestro_dossier_v1') &&
    record.projectData &&
    typeof record.projectData === 'object';

  if (!isV1Cartridge && !isLegacyEnvelope) {
    return {
      valid: false,
      errorCode: 'SCHEMA',
      errorMessage: getLocalizedBuildError('SCHEMA', lang),
    };
  }

  if (isLegacyEnvelope) {
    const pd = record.projectData as Partial<ProjectData>;
    if (typeof pd.title !== 'string' || !Array.isArray(pd.poles)) {
      return {
        valid: false,
        errorCode: 'SPATIAL',
        errorMessage: getLocalizedBuildError('SPATIAL', lang),
      };
    }
    const poles = sanitizeLegacyOrCartridgePoles(pd.poles);
    if (!poles) {
      return {
        valid: false,
        errorCode: 'SPATIAL',
        errorMessage: getLocalizedBuildError('SPATIAL', lang),
      };
    }
    const cartridge: MaestroBuildCartridge = {
      schemaVersion: '1.0',
      kind: 'maestro_build_cartridge',
      metadata: {
        name: repairMojibake(pd.title).trim() || 'Imported Maestro Build',
        author: 'MAESTRO Export',
        description: pd.domain ? String(pd.domain) : '',
        createdAt:
          typeof record.exportedAt === 'string'
            ? record.exportedAt
            : new Date().toISOString(),
        theme: pd.isStudyMode
          ? 'purple'
          : pd.isComptaMode
            ? 'green'
            : poles.length > 0
              ? 'red'
              : 'white',
      },
      spatial: {
        title: repairMojibake(pd.title).trim() || 'Maestro Universe',
        domain: typeof pd.domain === 'string' ? pd.domain : undefined,
        workspaceProfile: pd.workspaceProfile,
        projectMeta: pd.projectMeta,
        isComptaMode: Boolean(pd.isComptaMode),
        isStudyMode: Boolean(pd.isStudyMode),
        poles,
        edges: sanitizeEdges(pd.edges),
      },
      sdkStorage: {},
      copilotPersona: {
        activePersona: pd.isStudyMode ? 'study' : pd.isComptaMode ? 'compta' : 'project',
        customInstructions: '',
      },
      personalData: {
        ...(record.comptaState && typeof record.comptaState === 'object'
          ? { comptaState: record.comptaState as ComptaState }
          : {}),
        ...(pd.studyData ? { studyData: sanitizeStudy(pd.studyData) } : {}),
        ...(record.learningMemory && typeof record.learningMemory === 'object'
          ? {
              learningMemory: sanitizeLearningMemory(
                record.learningMemory as Partial<MaestroLearningMemory>
              ),
            }
          : {}),
      },
    };
    return {
      valid: true,
      cartridge,
      summary: summarizeBuildCartridge(cartridge),
    };
  }

  // Strict schemaVersion "1.0" validation
  const spatial = record.spatial as Record<string, unknown> | undefined;
  if (!spatial || typeof spatial !== 'object' || !Array.isArray(spatial.poles)) {
    return {
      valid: false,
      errorCode: 'SPATIAL',
      errorMessage: getLocalizedBuildError('SPATIAL', lang),
    };
  }

  const sanitizedPoles = sanitizeLegacyOrCartridgePoles(spatial.poles);
  if (!sanitizedPoles) {
    return {
      valid: false,
      errorCode: 'SPATIAL',
      errorMessage: getLocalizedBuildError('SPATIAL', lang),
    };
  }

  const rawMeta =
    record.metadata && typeof record.metadata === 'object'
      ? (record.metadata as Record<string, unknown>)
      : {};
  const rawSdk =
    record.sdkStorage && typeof record.sdkStorage === 'object' && !Array.isArray(record.sdkStorage)
      ? (record.sdkStorage as Record<string, unknown>)
      : {};
  const sdkStorage: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawSdk)) {
    if (typeof k === 'string' && k.trim() && typeof v === 'string') {
      sdkStorage[k] = v;
    }
  }

  const rawPersona =
    record.copilotPersona && typeof record.copilotPersona === 'object'
      ? (record.copilotPersona as Record<string, unknown>)
      : {};
  const activePersona: CopilotPersonaId =
    rawPersona.activePersona === 'nu' ||
    rawPersona.activePersona === 'project' ||
    rawPersona.activePersona === 'compta' ||
    rawPersona.activePersona === 'study'
      ? rawPersona.activePersona
      : 'project';

  const rawPersonal =
    record.personalData && typeof record.personalData === 'object'
      ? (record.personalData as Record<string, unknown>)
      : undefined;

  const metaName =
    typeof rawMeta.name === 'string' && rawMeta.name.trim()
      ? repairMojibake(rawMeta.name).trim().slice(0, 120)
      : typeof spatial.title === 'string' && spatial.title.trim()
        ? repairMojibake(spatial.title).trim().slice(0, 120)
        : 'Maestro Build';

  const cartridge: MaestroBuildCartridge = {
    schemaVersion: '1.0',
    kind: 'maestro_build_cartridge',
    metadata: {
      name: metaName,
      author:
        typeof rawMeta.author === 'string' && rawMeta.author.trim()
          ? repairMojibake(rawMeta.author).trim().slice(0, 80)
          : 'Community Architect',
      description:
        typeof rawMeta.description === 'string'
          ? repairMojibake(rawMeta.description).trim().slice(0, 600)
          : '',
      createdAt:
        typeof rawMeta.createdAt === 'string' && rawMeta.createdAt
          ? rawMeta.createdAt
          : new Date().toISOString(),
      theme: isThemeKey(rawMeta.theme) ? rawMeta.theme : 'red',
    },
    spatial: {
      title:
        typeof spatial.title === 'string' && spatial.title.trim()
          ? repairMojibake(spatial.title).trim().slice(0, 140)
          : metaName,
      domain:
        typeof spatial.domain === 'string'
          ? repairMojibake(spatial.domain).trim().slice(0, 120)
          : undefined,
      workspaceProfile:
        spatial.workspaceProfile === 'study' ||
        spatial.workspaceProfile === 'compta_quant' ||
        spatial.workspaceProfile === 'code_nu' ||
        spatial.workspaceProfile === 'projet'
          ? spatial.workspaceProfile
          : undefined,
      projectMeta:
        spatial.projectMeta && typeof spatial.projectMeta === 'object'
          ? (spatial.projectMeta as ProjectData['projectMeta'])
          : undefined,
      isComptaMode: Boolean(spatial.isComptaMode),
      isStudyMode: Boolean(spatial.isStudyMode),
      poles: sanitizedPoles,
      edges: sanitizeEdges(spatial.edges),
    },
    sdkStorage,
    copilotPersona: {
      activePersona,
      customInstructions:
        typeof rawPersona.customInstructions === 'string'
          ? rawPersona.customInstructions.slice(0, 4000)
          : '',
    },
    ...(rawPersonal
      ? {
          personalData: {
            ...(rawPersonal.comptaState && typeof rawPersonal.comptaState === 'object'
              ? { comptaState: rawPersonal.comptaState as ComptaState }
              : {}),
            ...(rawPersonal.studyData && typeof rawPersonal.studyData === 'object'
              ? { studyData: sanitizeStudy(rawPersonal.studyData as StudyDataset) }
              : {}),
            ...(rawPersonal.learningMemory &&
            typeof rawPersonal.learningMemory === 'object'
              ? {
                  learningMemory: sanitizeLearningMemory(
                    rawPersonal.learningMemory as Partial<MaestroLearningMemory>
                  ),
                }
              : {}),
          },
        }
      : {}),
  };

  return {
    valid: true,
    cartridge,
    summary: summarizeBuildCartridge(cartridge),
  };
}

function sanitizeLegacyOrCartridgePoles(rawPoles: unknown[]): Pole[] | null {
  const out: Pole[] = [];
  for (let idx = 0; idx < rawPoles.length; idx += 1) {
    const raw = rawPoles[idx];
    if (!raw || typeof raw !== 'object') return null;
    const p = raw as Partial<Pole>;
    if (typeof p.name !== 'string' || !p.name.trim()) return null;
    out.push({
      id:
        typeof p.id === 'string' && p.id.trim()
          ? p.id.trim()
          : `pole_${idx + 1}`,
      name: repairMojibake(p.name).trim().slice(0, 140),
      role: typeof p.role === 'string' ? repairMojibake(p.role).slice(0, 260) : '',
      studyModule: p.studyModule,
      customModule: sanitizeCustomModule(p.customModule),
      subSpheres: sanitizeSubSpheres(p.subSpheres, `${idx}`, 0),
    });
  }
  return out;
}

export function cartridgeToProjectData(cartridge: MaestroBuildCartridge): ProjectData {
  return {
    title: cartridge.spatial.title || cartridge.metadata.name,
    domain: cartridge.spatial.domain,
    workspaceProfile: cartridge.spatial.workspaceProfile,
    projectMeta: cartridge.spatial.projectMeta,
    isComptaMode: cartridge.spatial.isComptaMode,
    isStudyMode: cartridge.spatial.isStudyMode,
    studyData: cartridge.personalData?.studyData,
    poles: cartridge.spatial.poles.map((p) => ({
      ...p,
      subSpheres: cloneSubTreeWithoutPersonal(p.subSpheres),
    })),
    edges: cartridge.spatial.edges.map((e) => ({ ...e })),
  };
}

export function mergeMaestroBuildIntoProject(
  currentProject: ProjectData,
  cartridge: MaestroBuildCartridge
): {
  mergedProject: ProjectData;
  addedPolesCount: number;
  addedEdgesCount: number;
  firstAddedPoleIdx: number;
  moduleIdRemap: Map<string, string>;
} {
  const idMap = new Map<string, string>();
  const moduleIdRemap = new Map<string, string>();
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const remapCustomModule = (
    mod: CustomSphereModule | undefined,
    suffix: string
  ): CustomSphereModule | undefined => {
    if (!mod) return undefined;
    const nextModId = `mod_graft_${stamp}_${suffix}`;
    if (mod.id) {
      moduleIdRemap.set(mod.id, nextModId);
    }
    return {
      ...mod,
      id: nextModId,
      updatedAt: new Date().toISOString(),
    };
  };

  const remapSubSpheres = (subs: SubSphere[], pathTag: string): SubSphere[] =>
    subs.map((s, idx) => {
      const nextId = `sub_graft_${stamp}_${pathTag}_${idx}`;
      idMap.set(s.id, nextId);
      return {
        ...s,
        id: nextId,
        customModule: remapCustomModule(s.customModule, `${pathTag}_${idx}`),
        children: s.children ? remapSubSpheres(s.children, `${pathTag}_${idx}`) : [],
      };
    });

  const existingCount = currentProject.poles.length;
  const firstAddedPoleIdx = existingCount;

  const graftedPoles: Pole[] = cartridge.spatial.poles.map((p, pIdx) => {
    const nextPoleId = `pole_graft_${stamp}_${pIdx}`;
    idMap.set(p.id, nextPoleId);
    const strippedName = p.name.replace(/^\d{2}\.\s*/, '').trim() || p.name;
    const numberedName = `${String(existingCount + pIdx + 1).padStart(2, '0')}. ${strippedName}`;
    return {
      ...p,
      id: nextPoleId,
      name: numberedName,
      customModule: remapCustomModule(p.customModule, `p${pIdx}`),
      subSpheres: remapSubSpheres(p.subSpheres, `p${pIdx}`),
    };
  });

  const graftedEdges: SpatialEdge[] = [];
  cartridge.spatial.edges.forEach((e, eIdx) => {
    const mappedFrom = e.fromId === 'control' ? 'control' : idMap.get(e.fromId);
    const mappedTo = e.toId === 'control' ? 'control' : idMap.get(e.toId);
    if (!mappedFrom || !mappedTo || mappedFrom === mappedTo) return;
    graftedEdges.push({
      ...e,
      id: `edge_graft_${stamp}_${eIdx}`,
      fromId: mappedFrom,
      toId: mappedTo,
    });
  });

  const mergedProject: ProjectData = {
    ...currentProject,
    poles: [...currentProject.poles, ...graftedPoles],
    edges: [...(currentProject.edges || []), ...graftedEdges],
  };

  return {
    mergedProject,
    addedPolesCount: graftedPoles.length,
    addedEdgesCount: graftedEdges.length,
    firstAddedPoleIdx,
    moduleIdRemap,
  };
}
