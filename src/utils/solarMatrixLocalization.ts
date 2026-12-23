import type { LangCode, SolarTaskSheet } from '../types/maestro';
import { DOMAIN_MATRICES, type LocalizedString } from './solarMatricesData';

function normKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

let cachedMap: Map<string, LocalizedString> | null = null;

function buildMap(): Map<string, LocalizedString> {
  const map = new Map<string, LocalizedString>();
  const register = (entry: LocalizedString | undefined) => {
    if (!entry) return;
    for (const l of ['fr', 'en', 'zh'] as const) {
      const val = entry[l];
      if (!val) continue;
      const k = normKey(val);
      if (k && !map.has(k)) {
        map.set(k, entry);
      }
    }
  };
  const registerList = (list: { fr: string[]; en: string[]; zh: string[] } | undefined) => {
    if (!list) return;
    const len = Math.max(list.fr.length, list.en.length, list.zh.length);
    for (let i = 0; i < len; i += 1) {
      register({
        fr: list.fr[i] ?? list.en[i] ?? list.zh[i] ?? '',
        en: list.en[i] ?? list.fr[i] ?? list.zh[i] ?? '',
        zh: list.zh[i] ?? list.en[i] ?? list.fr[i] ?? '',
      });
    }
  };

  for (const matrix of Object.values(DOMAIN_MATRICES)) {
    register(matrix.label);
    register(matrix.summary);
    for (const risk of matrix.risks) {
      register(risk.label);
      register(risk.mitigation);
    }
    for (const res of matrix.resources) {
      register(res.role);
      register(res.allocation);
    }
    for (const pole of matrix.poles) {
      register(pole.name);
      register(pole.role);
      for (const sub of pole.subSpheres) {
        register(sub.name);
        register(sub.objective);
        register(sub.deliverable);
        registerList(sub.steps);
        registerList(sub.constraints);
        for (const r of sub.resources) {
          register(r.title);
        }
      }
    }
  }

  return map;
}

function getLookupMap(): Map<string, LocalizedString> {
  if (!cachedMap) {
    cachedMap = buildMap();
  }
  return cachedMap;
}

export function localizeSolarMatrixText(
  raw: string | undefined,
  lang: LangCode
): string {
  if (!raw) return '';
  const k = normKey(raw);
  if (!k) return raw;
  const hit = getLookupMap().get(k);
  if (hit) {
    return hit[lang] || hit.en || hit.fr || raw;
  }
  return raw;
}

export function localizeSolarTimeline(
  raw: string | undefined,
  lang: LangCode
): string {
  if (!raw) return '';
  const match = raw.match(
    /(?:Semaines|Weeks|第)\s*(\d+)\s*[-–]\s*(\d+)\s*(?:周)?\s*[（(]?(?:~|约\s*)?(\d+)\s*(?:j|d|天)[）)]?/i
  );
  if (!match) return raw;
  const [, start, end, days] = match;
  if (lang === 'en') return `Weeks ${start}-${end} (~${days} d)`;
  if (lang === 'zh') return `第 ${start}-${end} 周（约 ${days} 天）`;
  return `Semaines ${start}-${end} (~${days} j)`;
}

export function localizeSolarTaskSheet(
  sheet: SolarTaskSheet,
  lang: LangCode
): SolarTaskSheet {
  return {
    ...sheet,
    objective: localizeSolarMatrixText(sheet.objective, lang),
    deliverable: localizeSolarMatrixText(sheet.deliverable, lang),
    steps: (sheet.steps || []).map((s) => localizeSolarMatrixText(s, lang)),
    constraints: (sheet.constraints || []).map((c) => localizeSolarMatrixText(c, lang)),
    timeline: localizeSolarTimeline(sheet.timeline, lang),
    resources: (sheet.resources || []).map((r) => ({
      ...r,
      title: localizeSolarMatrixText(r.title, lang),
    })),
  };
}
