import type {
  LangCode,
  Pole,
  ProjectData,
  ProjectPlanMeta,
  StudyModuleId,
  SubSphere,
} from '../types/maestro';
import {
  getRawTranslation,
  getStudyModuleDisplayName,
  hasTranslationKey,
  translateKey,
} from '../i18n/translations';
import { localizeSolarMatrixText } from './solarMatrixLocalization';

const LANGS: LangCode[] = ['fr', 'en', 'zh'];

function normalizeLookup(val: string | undefined): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchesAnyLanguageTranslation(rawValue: string, dictKey: string): boolean {
  const normRaw = normalizeLookup(rawValue);
  if (!normRaw) return false;
  for (const l of LANGS) {
    const candidate = getRawTranslation(l, dictKey);
    if (candidate && normalizeLookup(candidate) === normRaw) {
      return true;
    }
  }
  return false;
}

function resolveWithDictKey(
  rawValue: string | undefined,
  dictKey: string | undefined,
  lang: LangCode
): string {
  const raw = (rawValue || '').trim();
  if (!dictKey) return rawValue || '';
  if (!raw) return translateKey(lang, dictKey);
  if (matchesAnyLanguageTranslation(raw, dictKey)) {
    return translateKey(lang, dictKey);
  }
  return rawValue || '';
}

const LEGACY_POLE_KEY_BY_ID: Record<string, string> = {
  gl: 'presetNode.compta_gl',
  paie: 'presetNode.compta_paie',
  etats: 'presetNode.compta_etats',
  data: 'presetNode.econ_data',
  analyse: 'presetNode.econ_analyse',
  modele: 'presetNode.econ_modele',
  discovery: 'presetNode.saas_discovery',
  build: 'presetNode.saas_build',
  gtm: 'presetNode.saas_gtm',
  runtime: 'presetNode.dev_runtime',
  scripts: 'presetNode.dev_scripts',
  frontend: 'presetNode.dev_frontend',
  gl_vat: 'presetNode.cq_gl_vat',
  expenses_jurisprudence: 'presetNode.cq_expenses_pole',
  etats_paie: 'presetNode.cq_etats_paie',
  quant_stats: 'presetNode.cq_quant_stats',
  proj_strategy: 'presetNode.proj_strategy',
  proj_arch: 'presetNode.proj_arch',
  proj_exec: 'presetNode.proj_exec',
  proj_budget: 'presetNode.proj_budget',
  proj_discovery: 'presetNode.sw_discovery',
  proj_lit: 'presetNode.rs_lit',
  proj_data: 'presetNode.rs_data',
  proj_analysis: 'presetNode.rs_analysis',
  proj_market: 'presetNode.bz_market',
  proj_finance: 'presetNode.bz_finance',
  proj_ops: 'presetNode.bz_ops',
};

const LEGACY_LIVRABLE_KEYS = [
  'presetNode.shared_livrable',
  'presetNode.dev_livrable',
  'presetNode.proj_livrable',
  'presetNode.sw_livrable',
  'presetNode.rs_livrable',
  'presetNode.bz_livrable',
];

const LEGACY_SUB_KEY_BY_ID: Record<string, string> = {
  c1: 'presetNode.compta_c1',
  c2: 'presetNode.compta_c2',
  c3: 'presetNode.compta_c3',
  c4: 'presetNode.compta_c4',
  c5: 'presetNode.compta_c5',
  c6: 'presetNode.compta_c6',
  d1: 'presetNode.econ_d1',
  d2: 'presetNode.econ_d2',
  d3: 'presetNode.econ_d3',
  a1: 'presetNode.econ_a1',
  m1: 'presetNode.econ_m1',
  s1: 'presetNode.saas_s1',
  s2: 'presetNode.saas_s2',
  s3: 'presetNode.saas_s3',
  s4: 'presetNode.saas_s4',
  s5: 'presetNode.saas_s5',
  dev_api: 'presetNode.dev_api',
  dev_db: 'presetNode.dev_db',
  dev_py: 'presetNode.dev_py',
  dev_ui: 'presetNode.dev_ui',
  dev_doc: 'presetNode.dev_doc',
  cq_close: 'presetNode.cq_close',
  cq_vat: 'presetNode.cq_vat',
  cq_expenses: 'presetNode.cq_expenses',
  cq_jurisprudence: 'presetNode.cq_jurisprudence',
  cq_pnl: 'presetNode.cq_pnl',
  cq_bilan: 'presetNode.cq_bilan',
  cq_series: 'presetNode.cq_series',
  cq_ardl: 'presetNode.cq_ardl',
  ps_1: 'presetNode.proj_ps1',
  ps_2: 'presetNode.proj_ps2',
  pa_1: 'presetNode.proj_pa1',
  pe_1: 'presetNode.proj_pe1',
  pb_1: 'presetNode.proj_pb1',
  pl_1: 'presetNode.proj_pl1',
  sw_1: 'presetNode.sw_1',
  sw_2: 'presetNode.sw_2',
  sw_3: 'presetNode.sw_3',
  sw_4: 'presetNode.sw_4',
  sw_5: 'presetNode.sw_5',
  sw_6: 'presetNode.sw_6',
  rs_1: 'presetNode.rs_1',
  rs_2: 'presetNode.rs_2',
  rs_3: 'presetNode.rs_3',
  rs_4: 'presetNode.rs_4',
  rs_5: 'presetNode.rs_5',
  bz_1: 'presetNode.bz_1',
  bz_2: 'presetNode.bz_2',
  bz_3: 'presetNode.bz_3',
  bz_4: 'presetNode.bz_4',
};

const LEGACY_L1_KEYS = [
  'presetNode.compta_l1',
  'presetNode.econ_l1',
  'presetNode.saas_l1',
];

const PROJECT_KEYS = [
  'presetProject.empty',
  'presetProject.compta',
  'presetProject.econ',
  'presetProject.saas',
  'presetProject.dev',
  'presetProject.compta_quant',
  'presetProject.code_nu',
  'presetProject.projet',
  'presetProject.tpl_software',
  'presetProject.tpl_research',
  'presetProject.tpl_business',
  'presetProject.tpl_custom',
];

const STATUS_FILE_KEYS = [
  'presetStatus.readyToCompile',
  'presetStatus.readyToCalculate',
  'presetStatus.readyToEdit',
  'presetStatus.readyToReconcile',
  'presetStatus.readyToEstimate',
  'presetStatus.generatorActive',
  'presetStatus.simulatorActive',
  'presetStatus.queueActiveShield',
  'presetStatus.airGapActive',
];

function inferProjectTranslationKey(project: ProjectData): string | undefined {
  if (project.translationKey) return project.translationKey;
  for (const key of PROJECT_KEYS) {
    if (matchesAnyLanguageTranslation(project.title, `${key}.title`)) {
      return key;
    }
  }
  return undefined;
}

function inferPoleBaseKey(pole: Pole): string | undefined {
  if (pole.translationKey) return pole.translationKey;
  if (pole.id === 'livrable') {
    for (const k of LEGACY_LIVRABLE_KEYS) {
      if (
        matchesAnyLanguageTranslation(pole.name, `${k}.name`) ||
        matchesAnyLanguageTranslation(pole.role, `${k}.desc`)
      ) {
        return k;
      }
    }
    return undefined;
  }
  if (pole.id === 'proj_arch') {
    if (
      matchesAnyLanguageTranslation(pole.name, 'presetNode.sw_arch.name') ||
      matchesAnyLanguageTranslation(pole.role, 'presetNode.sw_arch.desc')
    ) {
      return 'presetNode.sw_arch';
    }
  }
  if (pole.id === 'proj_exec') {
    if (
      matchesAnyLanguageTranslation(pole.name, 'presetNode.sw_exec.name') ||
      matchesAnyLanguageTranslation(pole.role, 'presetNode.sw_exec.desc')
    ) {
      return 'presetNode.sw_exec';
    }
  }
  return LEGACY_POLE_KEY_BY_ID[pole.id];
}

function inferSubBaseKey(sub: SubSphere): string | undefined {
  if (sub.translationKey) return sub.translationKey;
  if (sub.id === 'l1') {
    for (const k of LEGACY_L1_KEYS) {
      if (matchesAnyLanguageTranslation(sub.name, `${k}.name`)) {
        return k;
      }
    }
    return undefined;
  }
  return LEGACY_SUB_KEY_BY_ID[sub.id];
}

function isStudyPole(node: unknown): node is Pole & { studyModule: StudyModuleId } {
  return (
    Boolean(node) &&
    typeof node === 'object' &&
    'studyModule' in (node as Record<string, unknown>) &&
    Boolean((node as { studyModule?: StudyModuleId }).studyModule)
  );
}

function isPole(node: unknown): node is Pole {
  return (
    Boolean(node) &&
    typeof node === 'object' &&
    'subSpheres' in (node as Record<string, unknown>)
  );
}

function isProjectData(node: unknown): node is ProjectData {
  return (
    Boolean(node) &&
    typeof node === 'object' &&
    'poles' in (node as Record<string, unknown>) &&
    'title' in (node as Record<string, unknown>)
  );
}

export function getLocalizedNodeTitle(
  node: ProjectData | Pole | SubSphere | null | undefined,
  lang: LangCode
): string {
  if (!node) return '';

  if (isProjectData(node)) {
    const pKey = inferProjectTranslationKey(node);
    if (pKey) {
      return resolveWithDictKey(node.title, `${pKey}.title`, lang);
    }
    return localizeSolarMatrixText(node.title, lang);
  }

  if (isPole(node)) {
    if (isStudyPole(node)) {
      const matchesDefault = LANGS.some(
        (l) =>
          normalizeLookup(getStudyModuleDisplayName(node.studyModule, l).name) ===
          normalizeLookup(node.name)
      );
      if (matchesDefault) {
        return getStudyModuleDisplayName(node.studyModule, lang).name;
      }
    }
    const baseKey = inferPoleBaseKey(node);
    if (baseKey) {
      const resolved = resolveWithDictKey(node.name, `${baseKey}.name`, lang);
      return resolved === node.name ? localizeSolarMatrixText(node.name, lang) : resolved;
    }
    return localizeSolarMatrixText(node.name, lang);
  }

  const sub = node as SubSphere;
  const subKey = inferSubBaseKey(sub);
  if (subKey) {
    const resolved = resolveWithDictKey(sub.name, `${subKey}.name`, lang);
    return resolved === sub.name ? localizeSolarMatrixText(sub.name, lang) : resolved;
  }
  return localizeSolarMatrixText(sub.name, lang);
}

export function getLocalizedNodeDescription(
  node: Pole | SubSphere | null | undefined,
  lang: LangCode
): string {
  if (!node) return '';

  if (isPole(node)) {
    if (isStudyPole(node)) {
      const matchesDefault = LANGS.some(
        (l) =>
          normalizeLookup(getStudyModuleDisplayName(node.studyModule, l).role) ===
          normalizeLookup(node.role)
      );
      if (matchesDefault) {
        return getStudyModuleDisplayName(node.studyModule, lang).role;
      }
    }
    const baseKey = inferPoleBaseKey(node);
    if (baseKey) {
      const resolved = resolveWithDictKey(node.role, `${baseKey}.desc`, lang);
      return resolved === node.role ? localizeSolarMatrixText(node.role, lang) : resolved;
    }
    return localizeSolarMatrixText(node.role, lang);
  }

  const sub = node as SubSphere;
  const subKey = inferSubBaseKey(sub);
  if (subKey) {
    const descKey = `${subKey}.desc`;
    if (hasTranslationKey(lang, descKey)) {
      const resolved = resolveWithDictKey(sub.description, descKey, lang);
      return resolved === sub.description
        ? localizeSolarMatrixText(sub.description, lang)
        : resolved;
    }
  }
  return localizeSolarMatrixText(sub.description, lang);
}

export function getLocalizedNodeSource(
  sub: SubSphere | null | undefined,
  lang: LangCode
): string {
  if (!sub) return '';
  const subKey = inferSubBaseKey(sub);
  if (subKey) {
    const sourceKey = `${subKey}.source`;
    if (hasTranslationKey(lang, sourceKey)) {
      const resolved = resolveWithDictKey(sub.source, sourceKey, lang);
      return resolved === sub.source ? localizeSolarMatrixText(sub.source, lang) : resolved;
    }
  }
  // Common UI placeholder sources
  if (matchesAnyLanguageTranslation(sub.source, 'inspector.dropDoc')) {
    return translateKey(lang, 'inspector.dropDoc');
  }
  return localizeSolarMatrixText(sub.source, lang);
}

export function getLocalizedNodeFile(
  sub: SubSphere | null | undefined,
  lang: LangCode
): string {
  if (!sub || !sub.file) return '';
  for (const statusKey of STATUS_FILE_KEYS) {
    if (matchesAnyLanguageTranslation(sub.file, statusKey)) {
      return translateKey(lang, statusKey);
    }
  }
  return sub.file;
}

export function getLocalizedProjectDomain(
  projectData: ProjectData | null | undefined,
  lang: LangCode
): string {
  if (!projectData) return '';
  const pKey = inferProjectTranslationKey(projectData);
  if (pKey && hasTranslationKey(lang, `${pKey}.domain`)) {
    if (!projectData.domain) return translateKey(lang, `${pKey}.domain`);
    const resolved = resolveWithDictKey(projectData.domain, `${pKey}.domain`, lang);
    return resolved === projectData.domain
      ? localizeSolarMatrixText(projectData.domain, lang)
      : resolved;
  }
  return localizeSolarMatrixText(projectData.domain, lang);
}

export function getLocalizedProjectObjective(
  meta: ProjectPlanMeta | undefined,
  lang: LangCode
): string {
  if (!meta) return '';
  const candidates = [
    'presetProject.projet.objective',
    'presetProject.tpl_software.objective',
    'presetProject.tpl_research.objective',
    'presetProject.tpl_business.objective',
    'presetProject.tpl_custom.objective',
  ];
  for (const k of candidates) {
    if (matchesAnyLanguageTranslation(meta.objective, k)) {
      return translateKey(lang, k);
    }
  }
  return localizeSolarMatrixText(meta.objective, lang);
}

export function getLocalizedProjectSummary(
  meta: ProjectPlanMeta | undefined,
  lang: LangCode
): string {
  if (!meta) return '';
  if (
    matchesAnyLanguageTranslation(
      meta.executiveSummary,
      'presetProject.projet.execSummary'
    )
  ) {
    return translateKey(lang, 'presetProject.projet.execSummary');
  }
  return localizeSolarMatrixText(meta.executiveSummary, lang);
}
