import type {
  ComptaState,
  LangCode,
  MaestroBackupEnvelope,
  ProjectData,
  StudyDataset,
} from '../types/maestro';
import { repairMojibake } from './fileExtractor';
import { sanitizeLearningMemory, sanitizeMemoryConcept } from './learningMemory';

export type AiErrorCode =
  | 'QUOTA_EXCEEDED'
  | 'AUTH_INVALID'
  | 'NETWORK'
  | 'INVALID_JSON'
  | 'SERVER';

export interface SafeJsonResult<T> {
  ok: boolean;
  data: T | null;
  error?: string;
}

/**
 * Strips trailing commas inside JSON objects/arrays outside string literals.
 */
function stripTrailingCommas(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j])) j += 1;
      if (j < input.length && (input[j] === '}' || input[j] === ']')) {
        continue;
      }
    }
    out += ch;
  }
  return out;
}

/**
 * Finds the first balanced JSON object `{...}` or array `[...]` substring
 * ignoring braces inside string literals.
 */
function extractBalancedJsonBlock(text: string): string | null {
  const startObj = text.indexOf('{');
  const startArr = text.indexOf('[');
  let start = -1;
  if (startObj !== -1 && startArr !== -1) {
    start = Math.min(startObj, startArr);
  } else {
    start = Math.max(startObj, startArr);
  }
  if (start === -1) return null;

  const openChar = text[start];
  const closeChar = openChar === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === openChar) {
      depth += 1;
    } else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

/**
 * Robustly parses LLM / API JSON responses that may include markdown code fences,
 * conversational preambles/postambles, BOM characters, or trailing commas.
 */
export function safeJsonParse<T = unknown>(rawText: string): SafeJsonResult<T> {
  if (typeof rawText !== 'string') {
    return { ok: false, data: null, error: 'Empty or non-string payload' };
  }

  const cleanInput = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleanInput) {
    return { ok: false, data: null, error: 'Empty JSON response' };
  }

  const candidates: string[] = [cleanInput];

  // Collect fenced code block contents (```json ... ```, ```maestro-action ... ```, or ``` ... ```)
  const fenceRegex = /```(?:json|maestro-action|javascript|js)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(cleanInput)) !== null) {
    if (match[1]?.trim()) {
      candidates.push(match[1].trim());
    }
  }

  const balanced = extractBalancedJsonBlock(cleanInput);
  if (balanced) {
    candidates.push(balanced);
  }

  for (const candidate of candidates) {
    try {
      return { ok: true, data: JSON.parse(candidate) as T };
    } catch {
      const noTrailing = stripTrailingCommas(candidate);
      try {
        return { ok: true, data: JSON.parse(noTrailing) as T };
      } catch {
        const subBalanced = extractBalancedJsonBlock(noTrailing);
        if (subBalanced) {
          try {
            return {
              ok: true,
              data: JSON.parse(stripTrailingCommas(subBalanced)) as T,
            };
          } catch {
            // Continue trying remaining candidates
          }
        }
      }
    }
  }

  return {
    ok: false,
    data: null,
    error: 'Unable to extract valid JSON block from model output',
  };
}

export function classifyAiError(
  statusOrErr?: number | unknown,
  rawMessage?: string
): AiErrorCode {
  const msg = (
    rawMessage ||
    (statusOrErr instanceof Error ? statusOrErr.message : String(statusOrErr || ''))
  ).toLowerCase();
  const status = typeof statusOrErr === 'number' ? statusOrErr : undefined;

  if (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('quota') ||
    msg.includes('quota_exceeded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('insufficient balance')
  ) {
    return 'QUOTA_EXCEEDED';
  }
  if (
    status === 401 ||
    status === 403 ||
    msg === 'auth_invalid' ||
    msg.includes('auth_invalid') ||
    msg.includes('authentication_error') ||
    msg.includes('authentication fails') ||
    msg.includes('invalid_api_key') ||
    msg.includes('incorrect api key') ||
    msg.includes('api key') ||
    msg.includes('api_key') ||
    msg.includes('missing_api_key') ||
    msg.includes('permission_denied') ||
    msg.includes('unauthorized') ||
    msg.includes('401')
  ) {
    return 'AUTH_INVALID';
  }
  if (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('econn') ||
    msg.includes('abort')
  ) {
    return 'NETWORK';
  }
  if (msg.includes('json') || msg.includes('unexpected token')) {
    return 'INVALID_JSON';
  }
  return 'SERVER';
}

export function formatAiErrorMessage(
  code: AiErrorCode,
  lang: LangCode,
  detail?: string
): string {
  const copy: Record<AiErrorCode, Record<LangCode, string>> = {
    QUOTA_EXCEEDED: {
      fr: 'Quota IA temporairement atteint (429). Basculement automatique vers le moteur autonome local.',
      en: 'AI quota temporarily reached (429). Automatically switching to local autonomous engine.',
      zh: 'AI 配额暂时已达上限 (429)。已自动切换至本地自治引擎。',
    },
    AUTH_INVALID: {
      fr: 'Clé API IA invalide, expirée ou non configurée. Mode autonome local activé.',
      en: 'AI API key is invalid, expired, or not configured. Local autonomous mode activated.',
      zh: 'AI API 密钥无效、已过期或未配置，已自动启用本地自治模式。',
    },
    NETWORK: {
      fr: 'Connexion réseau instable ou serveur indisponible. Mode autonome local utilisé.',
      en: 'Unstable network or server unreachable. Local autonomous mode used.',
      zh: '网络连接不稳定或服务不可达，已使用本地自治模式。',
    },
    INVALID_JSON: {
      fr: 'Réponse IA mal formatée interceptée par safeJsonParse. Repli local sécurisé activé.',
      en: 'Malformed AI response intercepted by safeJsonParse. Safe local fallback activated.',
      zh: 'safeJsonParse 拦截到格式异常的 AI 响应，已启用安全本地回退。',
    },
    SERVER: {
      fr: 'Service IA indisponible. Repli automatique vers le mode autonome local.',
      en: 'AI service unavailable. Automatic fallback to local autonomous mode.',
      zh: 'AI 服务暂不可用，已自动回退至本地自治模式。',
    },
  };
  const base = copy[code][lang] || copy[code].fr;
  return detail ? `${base} (${detail})` : base;
}

function sanitizeCustomModule(raw: unknown): ProjectData['poles'][number]['customModule'] | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const m = raw as Record<string, unknown>;
  if (typeof m.code !== 'string') return undefined;
  const themeKey =
    m.themeKey === 'white' ||
    m.themeKey === 'red' ||
    m.themeKey === 'green' ||
    m.themeKey === 'purple'
      ? m.themeKey
      : 'purple';
  const mode = m.mode === 'react' ? 'react' : 'html';
  return {
    id: typeof m.id === 'string' && m.id.trim() ? m.id : `mod_${Date.now()}`,
    name: typeof m.name === 'string' && m.name.trim() ? m.name.slice(0, 120) : 'Custom Module',
    themeKey,
    accentColor:
      typeof m.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(m.accentColor)
        ? m.accentColor
        : '#a855f7',
    mode,
    code: m.code,
    promptOrigin: typeof m.promptOrigin === 'string' ? m.promptOrigin.slice(0, 800) : undefined,
    createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
    updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : new Date().toISOString(),
  };
}

function sanitizeSubSpheresRecursive(
  rawList: unknown,
  prefix: string,
  depth = 0
): ProjectData['poles'][number]['subSpheres'] {
  if (!Array.isArray(rawList) || depth > 10) return [];
  return rawList
    .filter((s) => s && typeof s === 'object' && typeof (s as { name?: unknown }).name === 'string')
    .map((rawItem, sIdx) => {
      const s = rawItem as ProjectData['poles'][number]['subSpheres'][number];
      return {
        id: typeof s.id === 'string' && s.id.trim() ? s.id : `sub_${prefix}_${sIdx}`,
        name: s.name.slice(0, 140),
        description: typeof s.description === 'string' ? s.description : undefined,
        keywords: Array.isArray(s.keywords)
          ? s.keywords.filter((k): k is string => typeof k === 'string').slice(0, 12)
          : [],
        source: typeof s.source === 'string' ? s.source : 'Import JSON',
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
        children: sanitizeSubSpheresRecursive(s.children, `${prefix}_${sIdx}`, depth + 1),
      };
    });
}

export function validateMaestroBackupEnvelope(
  raw: unknown
): { valid: true; data: MaestroBackupEnvelope } | { valid: false; reason: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, reason: 'Invalid JSON root object' };
  }
  const obj = raw as Partial<MaestroBackupEnvelope> & {
    poles?: unknown;
    title?: unknown;
  };

  // Support MaestroBackupEnvelope (.maestro / .json) and raw ProjectData exports
  let projectData: ProjectData | undefined;
  let comptaState: ComptaState | undefined;

  if (obj.projectData && typeof obj.projectData === 'object') {
    projectData = obj.projectData;
    comptaState = obj.comptaState;
  } else if (typeof obj.title === 'string' && Array.isArray(obj.poles)) {
    projectData = raw as ProjectData;
  }

  if (!projectData || typeof projectData.title !== 'string' || !Array.isArray(projectData.poles)) {
    return { valid: false, reason: 'Missing valid projectData (title & poles)' };
  }

  const sanitizedPoles = projectData.poles
    .filter((p) => p && typeof p === 'object' && typeof p.name === 'string')
    .map((p, idx) => ({
      id: typeof p.id === 'string' && p.id.trim() ? p.id : `pole_${idx + 1}`,
      name: p.name.slice(0, 140),
      role: typeof p.role === 'string' ? p.role.slice(0, 260) : '',
      studyModule: p.studyModule,
      customModule: sanitizeCustomModule(p.customModule),
      subSpheres: sanitizeSubSpheresRecursive(p.subSpheres, `${idx}`, 0),
    }));

  const sanitizedEdges = Array.isArray(projectData.edges)
    ? projectData.edges
        .filter(
          (e) =>
            e &&
            typeof e === 'object' &&
            typeof e.fromId === 'string' &&
            typeof e.toId === 'string' &&
            e.fromId !== e.toId
        )
        .map((e, idx) => ({
          id: typeof e.id === 'string' && e.id.trim() ? e.id : `edge_${idx + 1}`,
          fromId: e.fromId,
          toId: e.toId,
          label: typeof e.label === 'string' ? e.label.slice(0, 100) : undefined,
          kind: (e.kind === 'financial' || e.kind === 'data' || e.kind === 'logical'
            ? e.kind
            : 'logical') as 'logical' | 'financial' | 'data',
          color:
            typeof e.color === 'string' && /^#[0-9a-f]{6}$/i.test(e.color)
              ? e.color
              : undefined,
        }))
    : undefined;

  const sanitizeStudyDataset = (rawStudy: StudyDataset | undefined): StudyDataset | undefined => {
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
  };

  return {
    valid: true,
    data: {
      schema:
        obj.schema === 'maestro_universe_v2'
          ? 'maestro_universe_v2'
          : 'maestro_dossier_v1',
      exportedAt:
        typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      projectData: {
        ...projectData,
        title: repairMojibake(projectData.title).replace(/\uFFFD+/g, ''),
        studyData: sanitizeStudyDataset(projectData.studyData),
        poles: sanitizedPoles,
        edges: sanitizedEdges,
      },
      comptaState,
      learningMemory:
        obj.learningMemory && typeof obj.learningMemory === 'object'
          ? sanitizeLearningMemory(obj.learningMemory)
          : undefined,
      aiProfile: obj.aiProfile,
    },
  };
}
