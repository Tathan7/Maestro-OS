import type {
  LangCode,
  MozartPreconfig,
  Pole,
  ProjectData,
  ProjectResourceItem,
  ProjectRiskItem,
  ProjectTemplateKey,
  SolarDomainKey,
  SolarTaskResource,
  SolarTaskSheet,
  SpatialEdge,
  SubSphere,
} from '../types/maestro';
import {
  extractJsonFromText,
  getActiveAiEngineSummary,
  runSmartAI,
} from './aiProviderConfig';
import { loadMozartPreconfig } from './mozartPreconfig';
import { DOMAIN_MATRICES, type DomainMatrix } from './solarMatricesData';
import {
  buildCapitalMarketsBlueprint,
  contextualizeBlueprintWithPrompt,
  extractPromptContext,
  isSampleProjectTitle,
} from './maestroPureEngine';


const DOMAIN_KEYWORDS: Record<Exclude<SolarDomainKey, 'general'>, string[]> = {
  engineering: [
    'voiture', 'vehicule', 'véhicule', 'auto', 'automobile', 'moteur', 'batterie',
    'chassis', 'châssis', 'carrosserie', 'frein', 'suspension', 'homologation',
    'electrique', 'électrique', 'prototype', 'cao', 'cad', 'robot', 'drone',
    'hardware', 'machine', 'capteur', 'pcb', 'usine', 'mecanique', 'mécanique',
    'car', 'vehicle', 'automotive', 'engine', 'battery', 'manufacturing', 'mechanical',
    'robotic', 'embedded', '汽车', '车辆', '发动机', '电池', '底盘', '硬件', '机械', '原型',
  ],
  software: [
    'app', 'application', 'site', 'web', 'saas', 'api', 'logiciel', 'code',
    'backend', 'frontend', 'react', 'node', 'python', 'database', 'cloud',
    'mobile', 'ios', 'android', 'devops', 'software', 'platform', 'webapp',
    '软件', '应用', '网站', '平台', '接口', '开发', '云端',
  ],
  finance: [
    'budget', 'finance', 'compta', 'comptabilite', 'comptabilité', 'bilan',
    'tresorerie', 'trésorerie', 'investissement', 'levée', 'levee', 'valorisation',
    'fiscal', 'audit', 'tarif', 'rentabilite', 'rentabilité', 'fonds',
    'ipo', 'ipos', 'cac40', 'cac 40', 'sbf120', 'sbf 120', 'euronext', 'nasdaq',
    'nyse', 'sp500', 'dax', 'ftse', 'bourse', 'boursier', 'boursiere', 'action',
    'actions', 'dividende', 'capitalisation', 'introduction en bourse', 'amf',
    'prospectus', 'm&a', 'lbo', 'dcf', 'obligation', 'obligations', 'marches',
    'accounting', 'valuation', 'funding', 'forecast', 'revenue', 'margin',
    'equity', 'stock', 'listing', 'shares', 'securities',
    '财务', '预算', '审计', '融资', '会计', '估值', '现金流', '上市', '新股', '股票', '证券',
  ],
  research: [
    'memoire', 'mémoire', 'these', 'thèse', 'recherche', 'etude', 'étude',
    'bibliographie', 'hypothese', 'hypothèse', 'dataset', 'experience', 'expérience',
    'statistique', 'article', 'revue', 'econometrie', 'économétrie', 'laboratoire',
    'thesis', 'research', 'study', 'paper', 'literature', 'experiment', 'survey',
    '论文', '研究', '实验', '文献', '调研', '课题',
  ],
  event: [
    'evenement', 'événement', 'conference', 'conférence', 'festival', 'salon',
    'concert', 'mariage', 'seminaire', 'séminaire', 'sommet', 'exhibition',
    'billetterie', 'scène', 'scene', 'traiteur', 'logistique', 'soiree', 'soirée',
    'event', 'summit', 'conference', 'venue', 'ticketing', 'catering',
    '活动', '会议', '峰会', '展览', '演出', '场地', '票务',
  ],
};

function normalizeMatchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function detectSolarDomain(text: string): SolarDomainKey {
  const norm = normalizeMatchText(text);
  let best: SolarDomainKey = 'general';
  let bestScore = 0;

  (Object.keys(DOMAIN_KEYWORDS) as Array<Exclude<SolarDomainKey, 'general'>>).forEach(
    (domain) => {
      let score = 0;
      for (const kw of DOMAIN_KEYWORDS[domain]) {
        const normKw = normalizeMatchText(kw);
        if (normKw.length <= 3) {
          const escaped = normKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          if (new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`).test(norm)) {
            score += 2;
          }
        } else if (norm.includes(normKw)) {
          score += normKw.length >= 6 ? 3 : 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = domain;
      }
    }
  );

  return bestScore > 0 ? best : 'general';
}


interface ParsedPlanSection {
  title: string;
  items: string[];
}

function cleanLinePrefix(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(?:[-*+•]|\[[ xX]\])\s+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/^[IVX]+\.\s+/i, '')
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/[:：]\s*$/, '')
    .trim();
}

function extractStringListFromValue(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const item of val) {
    if (typeof item === 'string' && item.trim().length >= 3) {
      out.push(item.trim().slice(0, 120));
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const label = obj.title ?? obj.name ?? obj.label ?? obj.task ?? obj.step;
      if (typeof label === 'string' && label.trim().length >= 3) {
        out.push(label.trim().slice(0, 120));
      }
    }
    if (out.length >= 5) break;
  }
  return out;
}

function parseStructuredJsonSections(rawText: string): ParsedPlanSection[] {
  const candidates: string[] = [];
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    candidates.push(trimmed);
  }
  const blockMatch = rawText.match(/\{[\s\S]{10,}\}|\[[\s\S]{10,}\]/);
  if (blockMatch && blockMatch[0] !== trimmed) {
    candidates.push(blockMatch[0]);
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      const sections: ParsedPlanSection[] = [];

      const pushArrayEntries = (arr: unknown[]) => {
        for (const entry of arr) {
          if (typeof entry === 'string' && entry.trim().length >= 3) {
            sections.push({ title: entry.trim().slice(0, 80), items: [] });
          } else if (entry && typeof entry === 'object') {
            const obj = entry as Record<string, unknown>;
            const rawTitle =
              obj.phase ?? obj.pole ?? obj.module ?? obj.section ?? obj.title ?? obj.name;
            if (typeof rawTitle === 'string' && rawTitle.trim().length >= 3) {
              const items = extractStringListFromValue(
                obj.tasks ?? obj.items ?? obj.subSpheres ?? obj.subtasks ?? obj.steps ?? obj.children
              );
              sections.push({ title: rawTitle.trim().slice(0, 80), items });
            }
          }
          if (sections.length >= 8) break;
        }
      };

      if (Array.isArray(parsed)) {
        pushArrayEntries(parsed);
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const nestedArr = obj.phases ?? obj.poles ?? obj.modules ?? obj.sections ?? obj.plan ?? obj.tasks;
        if (Array.isArray(nestedArr)) {
          pushArrayEntries(nestedArr);
        } else {
          for (const [k, v] of Object.entries(obj)) {
            if (k.trim().length >= 3 && Array.isArray(v)) {
              const items = extractStringListFromValue(v);
              if (items.length > 0) {
                sections.push({ title: k.trim().slice(0, 80), items });
              }
            }
            if (sections.length >= 8) break;
          }
        }
      }

      if (sections.length > 0) {
        return sections.slice(0, 8);
      }
    } catch {
      // Fall through to CSV / Markdown parsing
    }
  }
  return [];
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseStructuredCsvSections(rawText: string): ParsedPlanSection[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3 && !/^={3,}|^-{3,}|^--- PAGE/.test(l));

  if (lines.length < 2) return [];

  const delimiter = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';
  const headerCols = splitCsvLine(lines[0], delimiter).map((c) =>
    normalizeMatchText(c)
  );
  if (headerCols.length < 2) return [];

  const phaseIdx = headerCols.findIndex((c) =>
    /^(phase|pole|pôle|module|axe|section|category|categorie|lot|stage|阶段|模块)$/.test(c)
  );
  const taskIdx = headerCols.findIndex((c) =>
    /^(task|tache|tâche|item|action|subsphere|livrable|deliverable|step|etape|任务|子项)$/.test(c)
  );
  if (phaseIdx === -1 || taskIdx === -1 || phaseIdx === taskIdx) return [];

  const grouped = new Map<string, string[]>();
  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const phase = (cols[phaseIdx] ?? '').trim().slice(0, 80);
    const task = (cols[taskIdx] ?? '').trim().slice(0, 120);
    if (phase.length < 3) continue;
    if (grouped.size >= 8 && !grouped.has(phase)) continue;
    const list = grouped.get(phase) ?? [];
    if (task.length >= 3 && !list.includes(task) && list.length < 5) {
      list.push(task);
    }
    grouped.set(phase, list);
  }

  return Array.from(grouped.entries())
    .map(([title, items]) => ({ title, items }))
    .slice(0, 8);
}

export function parsePlanSections(rawText: string): ParsedPlanSection[] {
  const jsonSections = parseStructuredJsonSections(rawText);
  if (jsonSections.length > 0) return jsonSections;

  const csvSections = parseStructuredCsvSections(rawText);
  if (csvSections.length > 0) return csvSections;

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2 && !/^={3,}|^-{3,}|^--- PAGE/.test(l));

  const sections: ParsedPlanSection[] = [];
  let current: ParsedPlanSection | null = null;

  for (const line of lines) {
    const isHeading =
      /^#{1,4}\s+/.test(line) ||
      /^(?:phase|etape|étape|axe|module|pole|pôle|section|step|part|stage|第[一二三四五六七八九十\d]+[步阶段部分])\b/i.test(
        line
      ) ||
      (/^\d+[.)]\s+/.test(line) && line.length <= 75 && !/[.!?]$/.test(line)) ||
      (/^[A-ZÀ-Ÿ0-9\s\-&/]{5,56}[:：]$/.test(line));

    const isBullet = /^(?:[-*+•]|\[[ xX]\])\s+/.test(line);

    if (isHeading) {
      const cleaned = cleanLinePrefix(line);
      if (cleaned.length >= 3 && cleaned.length <= 80) {
        current = { title: cleaned, items: [] };
        sections.push(current);
      }
      continue;
    }

    if (isBullet) {
      const cleaned = cleanLinePrefix(line);
      if (cleaned.length >= 3) {
        if (!current) {
          current = { title: cleaned.slice(0, 48), items: [] };
          sections.push(current);
        } else if (current.items.length < 5) {
          current.items.push(cleaned.slice(0, 120));
        }
      }
    }
  }

  return sections.filter((s) => s.title.length >= 3).slice(0, 8);
}

function formatTimeline(weeks: [number, number], lang: LangCode): string {
  const [start, end] = weeks;
  const days = Math.max(3, (end - start + 1) * 5);
  if (lang === 'en') return `Weeks ${start}-${end} (~${days} d)`;
  if (lang === 'zh') return `第 ${start}-${end} 周（约 ${days} 天）`;
  return `Semaines ${start}-${end} (~${days} j)`;
}

function pick<T>(obj: { fr: T; en: T; zh: T }, lang: LangCode): T {
  return obj[lang] ?? obj.fr;
}

function buildGenericTaskSheetForParsedItem(
  itemTitle: string,
  poleTitle: string,
  domain: SolarDomainKey,
  order: number,
  weeks: [number, number],
  lang: LangCode,
  matrix: DomainMatrix
): SolarTaskSheet {
  const templateSub =
    matrix.poles[Math.min(matrix.poles.length - 1, Math.floor((order - 1) / 2))]
      ?.subSpheres[0] || matrix.poles[0].subSpheres[0];

  const objective =
    lang === 'en'
      ? `Execute "${itemTitle}" within ${poleTitle} and validate against target specs.`
      : lang === 'zh'
        ? `在「${poleTitle}」阶段完成「${itemTitle}」并对照目标指标验收。`
        : `Réaliser « ${itemTitle} » dans l’axe ${poleTitle} et valider sa conformité.`;

  const deliverable =
    lang === 'en'
      ? `Completed deliverable and verification note for: ${itemTitle}`
      : lang === 'zh'
        ? `「${itemTitle}」对应可交付成果与验收记录。`
        : `Livrable complet et fiche de validation pour : ${itemTitle}`;

  const steps =
    lang === 'en'
      ? [
          `Confirm scope, inputs, and owner for "${itemTitle}".`,
          `Produce the draft artifact aligned with ${pick(matrix.label, lang)} standards.`,
          `Review constraints, test outputs, and close any open gaps.`,
        ]
      : lang === 'zh'
        ? [
            `明确「${itemTitle}」的范围、输入条件与责任人。`,
            `遵循「${pick(matrix.label, lang)}」规范输出初版成果。`,
            `复核约束条件与验收指标，闭环整改偏差。`,
          ]
        : [
            `Valider périmètre, intrants et responsable pour « ${itemTitle} ».`,
            `Produire le livrable selon les standards ${pick(matrix.label, lang)}.`,
            `Contrôler les contraintes, tester et clôturer les écarts.`,
          ];

  return {
    objective,
    deliverable,
    steps,
    constraints: pick(templateSub.constraints, lang),
    timeline: formatTimeline(weeks, lang),
    criticalOrder: order,
    domain,
    resources: templateSub.resources.map((r) => ({
      title: pick(r.title, lang),
      type: r.type,
      queryOrUrl: r.queryOrUrl,
    })),
  };
}

function buildDeterministicBlueprint(params: {
  title: string;
  promptText: string;
  documentsText: string;
  documentNames: string[];
  deadline: string;
  lang: LangCode;
}): ProjectData {
  const { title, promptText, documentsText, documentNames, deadline, lang } = params;
  const ctx = extractPromptContext(title, promptText, documentsText, lang);
  const parsedSections = parsePlanSections(`${promptText}\n\n${documentsText}`);

  // Dedicated institutional-grade blueprint for IPO / CAC40 / equity / capital markets prompts
  // when the user hasn't pasted an explicit multi-heading outline.
  if (ctx.isCapitalMarkets && parsedSections.length < 2) {
    return buildCapitalMarketsBlueprint(
      ctx,
      deadline,
      lang,
      documentNames,
      documentsText,
      promptText
    );
  }

  const usableTitle = isSampleProjectTitle(title) && promptText.trim() ? '' : title;
  const combinedText = [promptText, promptText, usableTitle, documentsText]
    .filter(Boolean)
    .join('\n\n');
  const domain = ctx.detectedDomainHint || detectSolarDomain(combinedText);
  const matrix = DOMAIN_MATRICES[domain];
  const resolvedTitle =
    ctx.subject ||
    usableTitle.trim() ||
    (promptText.trim().split(/[\n.!?]/)[0] || '').trim().slice(0, 64) ||
    pick(matrix.label, lang);

  let orderCounter = 1;
  const basePoles: Pole[] = matrix.poles.map((pSeed, pIdx) => {
    const subSpheres: SubSphere[] = pSeed.subSpheres.map((sSeed, sIdx) => {
      const sheet: SolarTaskSheet = {
        objective: pick(sSeed.objective, lang),
        deliverable: pick(sSeed.deliverable, lang),
        steps: pick(sSeed.steps, lang),
        constraints: pick(sSeed.constraints, lang),
        timeline: formatTimeline(sSeed.weeks, lang),
        criticalOrder: orderCounter++,
        domain,
        resources: sSeed.resources.map((r) => ({
          title: pick(r.title, lang),
          type: r.type,
          queryOrUrl: r.queryOrUrl,
        })),
      };
      return {
        id: `sub_${domain}_${pIdx}_${sIdx}_${Date.now().toString(36)}`,
        name: pick(sSeed.name, lang),
        description: sheet.objective,
        keywords: sSeed.keywords,
        source: sheet.resources[0]?.title || pick(matrix.label, lang),
        url: sheet.resources[0]?.queryOrUrl || '',
        status: 'empty',
        workStatus: 'todo',
        dueDate: deadline,
        file: '',
        rawContent: '',
        audit: null,
        taskSheet: sheet,
      };
    });

    return {
      id: `pole_${domain}_${pIdx}_${Date.now().toString(36)}`,
      name: pick(pSeed.name, lang),
      role: pick(pSeed.role, lang),
      weight: pSeed.weight,
      progressPct: 0,
      dueDate: deadline,
      subSpheres,
    };
  });

  // Merge parsed user sections from prompt or imported documents so custom specs never get ignored
  let finalPoles: Pole[] = basePoles;

  if (parsedSections.length >= 2) {
    const usedTitles = new Set<string>();
    const parsedPoles: Pole[] = parsedSections.map((sec, idx) => {
      usedTitles.add(normalizeMatchText(sec.title));
      const weekStart = idx * 2 + 1;
      const weekEnd = weekStart + 2;
      const rawItems =
        sec.items.length > 0
          ? sec.items
          : [
              lang === 'en'
                ? `Define & execute: ${sec.title}`
                : lang === 'zh'
                  ? `规划与推进：${sec.title}`
                  : `Cadrer & livrer : ${sec.title}`,
              lang === 'en'
                ? `Validate deliverables: ${sec.title}`
                : lang === 'zh'
                  ? `验收交付物：${sec.title}`
                  : `Valider les livrables : ${sec.title}`,
            ];

      const subs: SubSphere[] = rawItems.slice(0, 4).map((item, sIdx) => {
        const sheet = buildGenericTaskSheetForParsedItem(
          item,
          sec.title,
          domain,
          orderCounter++,
          [weekStart, weekEnd],
          lang,
          matrix
        );
        return {
          id: `sub_parsed_${idx}_${sIdx}_${Date.now().toString(36)}`,
          name: item.slice(0, 56),
          description: sheet.objective,
          keywords: [domain, ...item.toLowerCase().split(/\W+/).filter((w) => w.length > 3).slice(0, 3)],
          source: sheet.resources[0]?.title || pick(matrix.label, lang),
          url: sheet.resources[0]?.queryOrUrl || '',
          status: 'empty',
          workStatus: 'todo',
          dueDate: deadline,
          file: documentNames[0] || '',
          rawContent: '',
          audit: null,
          taskSheet: sheet,
        };
      });

      return {
        id: `pole_parsed_${idx}_${Date.now().toString(36)}`,
        name: sec.title.slice(0, 56),
        role:
          lang === 'en'
            ? `Extracted phase (${pick(matrix.label, lang)})`
            : lang === 'zh'
              ? `从方案提取的阶段（${pick(matrix.label, lang)}）`
              : `Phase extraite (${pick(matrix.label, lang)})`,
        weight: Math.round(100 / Math.max(parsedSections.length, 1)),
        progressPct: 0,
        dueDate: deadline,
        subSpheres: subs,
      };
    });

    // Ensure at least the domain validation/risks planet is present if not already covered
    const hasValidation = parsedPoles.some((p) =>
      /(valid|test|qa|audit|homolog|certif|bilan|验收|测试|认证)/i.test(p.name)
    );
    if (!hasValidation && basePoles.length > 0) {
      const lastDomainPole = basePoles[basePoles.length - 1];
      if (!usedTitles.has(normalizeMatchText(lastDomainPole.name))) {
        parsedPoles.push(lastDomainPole);
      }
    }
    finalPoles = parsedPoles.slice(0, 8);
  }

  // Sequential critical-path links between planets
  const edges: SpatialEdge[] = [];
  for (let i = 0; i < finalPoles.length - 1; i++) {
    edges.push({
      id: `edge_crit_${i}`,
      fromId: finalPoles[i].id,
      toId: finalPoles[i + 1].id,
      label:
        lang === 'en'
          ? 'Sequence'
          : lang === 'zh'
            ? '关键路径'
            : 'Séquence',
      kind: 'logical',
    });
  }

  const risks: ProjectRiskItem[] = matrix.risks.map((r, i) => ({
    id: `risk_${domain}_${i}`,
    label: pick(r.label, lang),
    severity: r.severity,
    mitigation: pick(r.mitigation, lang),
  }));

  const resources: ProjectResourceItem[] = matrix.resources.map((r, i) => ({
    id: `res_${domain}_${i}`,
    role: pick(r.role, lang),
    allocation: pick(r.allocation, lang),
  }));

  const compiledFrom = [
    promptText.trim() ? 'prompt' : '',
    ...documentNames,
  ]
    .filter(Boolean)
    .join(', ');

  const rawBlueprint: ProjectData = {
    title: resolvedTitle,
    domain: `${pick(matrix.label, lang)} · ${finalPoles.length} ${
      lang === 'en' ? 'planets' : lang === 'zh' ? '颗行星' : 'planètes'
    }`,
    analysisMode: 'heuristic',
    workspaceProfile: 'projet',
    isComptaMode: false,
    isStudyMode: false,
    poles: finalPoles,
    edges,
    importedPlanText: documentsText.slice(0, 12000),
    projectMeta: {
      template: matrix.templateFallback,
      objective: promptText.trim() || resolvedTitle,
      deadline,
      executiveSummary: pick(matrix.summary, lang),
      risks,
      resources,
      workingNotes: documentsText.slice(0, 6000),
      domainKey: domain,
      compiledFrom: compiledFrom || 'maestro-pure',
    },
  };

  return parsedSections.length < 2
    ? contextualizeBlueprintWithPrompt(rawBlueprint, ctx, lang, deadline)
    : rawBlueprint;
}

interface AiEnrichmentPayload {
  executiveSummary?: string;
  planets?: Array<{
    name?: string;
    role?: string;
    subSpheres?: Array<{
      name?: string;
      objective?: string;
      deliverable?: string;
      steps?: string[];
      constraints?: string[];
      timeline?: string;
      criticalOrder?: number;
    }>;
  }>;
  risks?: Array<{
    label?: string;
    severity?: 'low' | 'medium' | 'high';
    mitigation?: string;
  }>;
}

export interface CompileSolarSystemParams {
  title: string;
  promptText: string;
  documentsText?: string;
  documentNames?: string[];
  deadline: string;
  lang: LangCode;
  forceNoAi?: boolean;
  preconfig?: MozartPreconfig;
  onStatus?: (msg: string) => void;
}

export interface CompiledProjectWithMeta extends ProjectData {
  aiFallbackReason?: string;
}

export async function compileSolarSystemProject(
  params: CompileSolarSystemParams
): Promise<CompiledProjectWithMeta> {
  const {
    title,
    promptText,
    documentsText = '',
    documentNames = [],
    deadline,
    lang,
    forceNoAi = false,
    onStatus,
  } = params;
  const preconfig = params.preconfig || loadMozartPreconfig();

  const deterministic = buildDeterministicBlueprint({
    title,
    promptText,
    documentsText,
    documentNames,
    deadline,
    lang,
  });

  if (forceNoAi || preconfig.mode === 'local_deterministic') {
    return deterministic;
  }

  const aiSummary = getActiveAiEngineSummary(lang);
  if (aiSummary.tier === 'algorithmic') {
    const reason =
      lang === 'en'
        ? 'No active AI model is loaded yet (enable WebGPU or add an API key)'
        : lang === 'zh'
          ? '尚未加载可用的 AI 模型（请启用 WebGPU 或添加 API 密钥）'
          : 'Aucun modèle IA actif prêt (activez WebGPU ou ajoutez une clé API)';
    return {
      ...deterministic,
      aiFallbackReason: reason,
    };
  }

  try {
    onStatus?.(
      lang === 'en'
        ? `Mozart (${aiSummary.engineName}) is architecting your universe...`
        : lang === 'zh'
          ? `Mozart（${aiSummary.engineName}）正在构建宇宙...`
          : `Mozart (${aiSummary.engineName}) génère votre architecture...`
    );

    const targetLangName =
      lang === 'en' ? 'English' : lang === 'zh' ? 'Simplified Chinese' : 'French';
    const userPayload = [
      `Project Title: ${deterministic.title}`,
      `Detected Domain: ${deterministic.projectMeta?.domainKey || 'general'}`,
      `Deadline: ${deadline}`,
      promptText.trim() ? `User Prompt / Plan:\n${promptText.trim().slice(0, 4500)}` : '',
      documentsText.trim()
        ? `Imported Document Excerpt:\n${documentsText.trim().slice(0, 4500)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const systemPrompt = [
      `You are Mozart, a rigorous senior project architect inside Maestro OS.`,
      `Return ONLY valid JSON (no markdown fences, no commentary, no emojis) in ${targetLangName}.`,
      `Design 4 to 6 concrete major planets and 2 to 3 subSpheres per planet tailored specifically to the user prompt.`,
      `Schema:`,
      `{"executiveSummary":"string","planets":[{"name":"string","role":"string","subSpheres":[{"name":"string","objective":"string","deliverable":"string","steps":["string"],"constraints":["string"],"timeline":"string","criticalOrder":1}]}],"risks":[{"label":"string","severity":"high|medium|low","mitigation":"string"}]}`,
    ].join('\n');

    const aiRes = await runSmartAI(userPayload, systemPrompt, {
      lang,
      temperature: 0.25,
      maxTokens: 2200,
      jsonMode: true,
      source: 'copilot',
    });

    if (aiRes.tier === 'algorithmic' || !aiRes.text.trim()) {
      const reason =
        lang === 'en'
          ? 'Configured AI engine did not respond'
          : lang === 'zh'
            ? '所选 AI 引擎未返回响应'
            : 'Le moteur IA configuré n’a pas répondu';
      return {
        ...deterministic,
        aiFallbackReason: reason,
      };
    }

    const parsed = extractJsonFromText<AiEnrichmentPayload>(aiRes.text);
    if (!parsed.planets || !Array.isArray(parsed.planets) || parsed.planets.length < 3) {
      const reason =
        lang === 'en'
          ? 'AI response was incomplete or not valid JSON'
          : lang === 'zh'
            ? 'AI 返回的 JSON 结构不完整'
            : 'Réponse IA incomplète ou JSON invalide';
      return {
        ...deterministic,
        aiFallbackReason: reason,
      };
    }

    const domain = deterministic.projectMeta?.domainKey || 'general';
    const matrix = DOMAIN_MATRICES[domain];
    let order = 1;

    const enrichedPoles: Pole[] = parsed.planets
      .filter((p) => p && typeof p.name === 'string' && p.name.trim())
      .slice(0, 7)
      .map((p, pIdx) => {
        const fallbackPole =
          deterministic.poles[Math.min(pIdx, deterministic.poles.length - 1)];
        const rawSubs =
          Array.isArray(p.subSpheres) && p.subSpheres.length > 0
            ? p.subSpheres
            : [];

        const subSpheres: SubSphere[] = rawSubs
          .filter((s) => s && typeof s.name === 'string' && s.name.trim())
          .slice(0, 4)
          .map((s, sIdx) => {
            const fallbackSub =
              fallbackPole.subSpheres[
                Math.min(sIdx, fallbackPole.subSpheres.length - 1)
              ];
            const fallbackSheet = fallbackSub.taskSheet!;
            const currentOrder =
              typeof s.criticalOrder === 'number' && s.criticalOrder > 0
                ? s.criticalOrder
                : order++;
            const sheet: SolarTaskSheet = {
              objective: s.objective?.trim() || fallbackSheet.objective,
              deliverable: s.deliverable?.trim() || fallbackSheet.deliverable,
              steps:
                Array.isArray(s.steps) && s.steps.length >= 2
                  ? s.steps.map((st) => String(st).trim()).filter(Boolean).slice(0, 5)
                  : fallbackSheet.steps,
              constraints:
                Array.isArray(s.constraints) && s.constraints.length >= 1
                  ? s.constraints.map((c) => String(c).trim()).filter(Boolean).slice(0, 4)
                  : fallbackSheet.constraints,
              timeline: s.timeline?.trim() || fallbackSheet.timeline,
              criticalOrder: currentOrder,
              domain,
              resources: fallbackSheet.resources,
            };
            return {
              id: `sub_ai_${pIdx}_${sIdx}_${Date.now().toString(36)}`,
              name: s.name!.trim().slice(0, 58),
              description: sheet.objective,
              keywords: fallbackSub.keywords,
              source: sheet.resources[0]?.title || pick(matrix.label, lang),
              url: sheet.resources[0]?.queryOrUrl || '',
              status: 'empty',
              workStatus: 'todo',
              dueDate: deadline,
              file: documentNames[0] || '',
              rawContent: '',
              audit: null,
              taskSheet: sheet,
            };
          });

        return {
          id: `pole_ai_${pIdx}_${Date.now().toString(36)}`,
          name: p.name!.trim().slice(0, 56),
          role: p.role?.trim() || fallbackPole.role,
          weight: Math.round(100 / Math.max(parsed.planets!.length, 1)),
          progressPct: 0,
          dueDate: deadline,
          subSpheres:
            subSpheres.length > 0 ? subSpheres : fallbackPole.subSpheres,
        };
      });

    if (enrichedPoles.length < 3) {
      return deterministic;
    }

    const edges: SpatialEdge[] = [];
    for (let i = 0; i < enrichedPoles.length - 1; i++) {
      edges.push({
        id: `edge_ai_crit_${i}`,
        fromId: enrichedPoles[i].id,
        toId: enrichedPoles[i + 1].id,
        label: lang === 'en' ? 'Sequence' : lang === 'zh' ? '关键路径' : 'Séquence',
        kind: 'logical',
      });
    }

    const refinedRisks: ProjectRiskItem[] =
      Array.isArray(parsed.risks) && parsed.risks.length > 0
        ? parsed.risks
            .filter((r) => r && r.label && r.mitigation)
            .slice(0, 5)
            .map((r, i) => ({
              id: `risk_ai_${i}`,
              label: r.label!.trim(),
              severity:
                r.severity === 'high' || r.severity === 'low'
                  ? r.severity
                  : 'medium',
              mitigation: r.mitigation!.trim(),
            }))
        : deterministic.projectMeta?.risks || [];

    return {
      ...deterministic,
      analysisMode: 'ai',
      poles: enrichedPoles,
      edges,
      projectMeta: {
        ...deterministic.projectMeta!,
        executiveSummary:
          parsed.executiveSummary?.trim() ||
          deterministic.projectMeta!.executiveSummary,
        risks: refinedRisks,
      },
    };
  } catch (err) {
    return {
      ...deterministic,
      aiFallbackReason:
        err instanceof Error ? err.message.slice(0, 120) : 'AI request error',
    };
  }
}
