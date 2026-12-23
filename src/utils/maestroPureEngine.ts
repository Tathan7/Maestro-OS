import type {
  LangCode,
  Pole,
  ProjectData,
  ProjectResourceItem,
  ProjectRiskItem,
  SolarDomainKey,
  SolarTaskSheet,
  SpatialEdge,
  SubSphere,
} from '../types/maestro';

export type OutputFormatKind =
  | 'presentation'
  | 'study'
  | 'dashboard'
  | 'app'
  | 'hardware'
  | 'event'
  | 'audit'
  | 'plan';

export interface PromptContext {
  subject: string;
  timeframeLabel: string;
  yearRange: string;
  outputFormat: OutputFormatKind;
  entities: string[];
  isCapitalMarkets: boolean;
  isPresentation: boolean;
  detectedDomainHint: SolarDomainKey | null;
}

const SAMPLE_TITLES = new Set([
  'prototype voiture electrique',
  'electric vehicle prototype',
  '城市电动原型车',
]);

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function isSampleProjectTitle(title: string): boolean {
  return SAMPLE_TITLES.has(normalizeText(title));
}

function formatTimeline(weeks: [number, number], lang: LangCode): string {
  const [start, end] = weeks;
  const days = Math.max(3, (end - start + 1) * 5);
  if (lang === 'en') return `Weeks ${start}-${end} (~${days} d)`;
  if (lang === 'zh') return `第 ${start}-${end} 周（约 ${days} 天）`;
  return `Semaines ${start}-${end} (~${days} j)`;
}

function extractTimeframe(raw: string, lang: LangCode): { label: string; yearRange: string } {
  const currentYear = new Date().getFullYear();

  // Explicit year range e.g. 2015-2025 or 2016 à 2026
  const rangeMatch = raw.match(/\b(19\d{2}|20\d{2})\s*(?:-|–|à|to|au|至)\s*(19\d{2}|20\d{2})\b/i);
  if (rangeMatch) {
    const startY = Number(rangeMatch[1]);
    const endY = Number(rangeMatch[2]);
    const span = Math.abs(endY - startY);
    const label =
      lang === 'en'
        ? `${startY}–${endY} (${span} yrs)`
        : lang === 'zh'
          ? `${startY}–${endY}（${span} 年）`
          : `${startY}–${endY} (${span} ans)`;
    return { label, yearRange: `${startY}–${endY}` };
  }

  // Relative years: "10 dernières années", "last 5 years", "近10年", "sur 10 ans"
  const relYearMatch =
    raw.match(/(\d{1,2})\s*(?:derni[eè]res?\s+ann[eé]es?|ans?)/i) ||
    raw.match(/(?:last|past)\s+(\d{1,2})\s*years?/i) ||
    raw.match(/(\d{1,2})\s*years?/i) ||
    raw.match(/近?\s*(\d{1,2})\s*年/);
  if (relYearMatch) {
    const yrs = Math.min(50, Math.max(1, Number(relYearMatch[1])));
    const startY = currentYear - yrs;
    const yearRange = `${startY}–${currentYear}`;
    const label =
      lang === 'en'
        ? `${yrs} yrs (${yearRange})`
        : lang === 'zh'
          ? `近 ${yrs} 年（${yearRange}）`
          : `${yrs} ans (${yearRange})`;
    return { label, yearRange };
  }

  // Months: "6 mois", "12 months"
  const monthMatch =
    raw.match(/(\d{1,2})\s*mois/i) ||
    raw.match(/(\d{1,2})\s*months?/i) ||
    raw.match(/(\d{1,2})\s*个?月/);
  if (monthMatch) {
    const m = Math.min(60, Math.max(1, Number(monthMatch[1])));
    const label =
      lang === 'en'
        ? `${m} months`
        : lang === 'zh'
          ? `${m} 个月`
          : `${m} mois`;
    return { label, yearRange: '' };
  }

  return { label: '', yearRange: '' };
}

function detectOutputFormat(norm: string): OutputFormatKind {
  if (/\b(presentation|slides?|diapo|powerpoint|pptx|pitch|keynote|soutenance|deck|expose)\b|演示|汇报|答辩/.test(norm)) {
    return 'presentation';
  }
  if (/\b(dashboard|tableau de bord|bi|kpi|visualisation|reporting)\b|看板|仪表盘/.test(norm)) {
    return 'dashboard';
  }
  if (/\b(app|application|saas|site|web|plateforme|api|webapp|mobile)\b|应用|网站|软件|平台/.test(norm)) {
    return 'app';
  }
  if (/\b(prototype|voiture|robot|drone|hardware|machine|vehicule|pcb)\b|原型|硬件|汽车|机器人/.test(norm)) {
    return 'hardware';
  }
  if (/\b(conference|festival|salon|evenement|seminaire|sommet|event|concert)\b|会议|活动|峰会/.test(norm)) {
    return 'event';
  }
  if (/\b(audit|conformite|controle|verification|inspection|rgpd|iso)\b|审计|合规/.test(norm)) {
    return 'audit';
  }
  if (/\b(etude|memoire|these|recherche|analyse|rapport|study|research|thesis|paper)\b|研究|论文|分析|报告/.test(norm)) {
    return 'study';
  }
  return 'plan';
}

const KNOWN_ENTITIES = [
  'CAC40',
  'CAC 40',
  'SBF120',
  'SBF 120',
  'IPO',
  'M&A',
  'LBO',
  'DCF',
  'PE',
  'VC',
  'ESG',
  'CSR',
  'RSE',
  'BCE',
  'FED',
  'AMF',
  'SEC',
  'ESMA',
  'EURONEXT',
  'NASDAQ',
  'NYSE',
  'SP500',
  'S&P 500',
  'DAX',
  'FTSE',
  'ETF',
  'B2B',
  'B2C',
  'SAAS',
  'API',
  'MVP',
  'RGPD',
  'GDPR',
  'IFRS',
  'PCG',
  'ISO',
  'BMS',
  'CAO',
  'CAD',
  'LLM',
  'IA',
  'AI',
  'KPI',
  'ROI',
  'EBITDA',
  'EBE',
  'TVA',
  'FACTUR-X',
];

function extractEntities(raw: string): string[] {
  const upper = raw.toUpperCase();
  const found: string[] = [];
  const seen = new Set<string>();

  for (const token of KNOWN_ENTITIES) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^A-Z0-9])${escaped}(?:[^A-Z0-9]|$)`);
    if (re.test(upper)) {
      const clean = token.replace(/\s+/g, '');
      if (!seen.has(clean)) {
        seen.add(clean);
        found.push(token);
      }
    }
  }

  // Also capture standalone uppercase acronyms (2..6 chars)
  const matches = raw.match(/\b[A-Z][A-Z0-9&]{1,6}\b/g) || [];
  for (const m of matches) {
    const norm = m.replace(/\s+/g, '');
    if (
      !seen.has(norm) &&
      !['LES', 'DES', 'PAR', 'POUR', 'UNE', 'AUX', 'SUR', 'EST', 'THE', 'AND', 'FOR', 'PDF', 'CSV', 'DOCX', 'JSON'].includes(m)
    ) {
      seen.add(norm);
      found.push(m);
    }
    if (found.length >= 6) break;
  }

  return found.slice(0, 6);
}

function cleanSubjectPhrase(rawTitle: string, promptText: string): string {
  const usableTitle =
    rawTitle.trim() && !isSampleProjectTitle(rawTitle) ? rawTitle.trim() : '';
  const firstLine = (promptText.trim().split(/[\n.!?]/)[0] || '').trim();
  const source = usableTitle || firstLine;
  if (!source) return '';

  const stripped = source
    .replace(
      /^(?:faire|réaliser|realiser|préparer|preparer|créer|creer|concevoir|construire|organiser|structurer|rédiger|rediger|présenter|presenter|build|create|design|prepare|make|draft|launch|write|presentation|présentation|étude|etude|analyse|recherche|projet|plan|dossier|mémoire|memoire)\s+(?:de\s+|d['’]|du\s+|des\s+|la\s+|le\s+|les\s+|un\s+|une\s+|sur\s+|about\s+|for\s+|on\s+|a\s+|an\s+|the\s+){0,3}/i,
      ''
    )
    .replace(/\s+(?:durant|pendant|over|during)\s+(?:les?\s+)?\d+\s*(?:derni[eè]res?\s+)?(?:ann[eé]es?|ans?|mois|years?|months?).*$/i, '')
    .trim();

  const candidate = stripped.length >= 4 ? stripped : source;
  const formatted = candidate.charAt(0).toUpperCase() + candidate.slice(1);
  return formatted.slice(0, 72);
}

export function extractPromptContext(
  title: string,
  promptText: string,
  documentsText: string,
  lang: LangCode
): PromptContext {
  const usableTitle = isSampleProjectTitle(title) ? '' : title.trim();
  const primary = [promptText.trim(), usableTitle].filter(Boolean).join('\n');
  const fullText = [primary, documentsText.slice(0, 3000)].filter(Boolean).join('\n');
  const norm = normalizeText(primary || fullText);

  const isCapitalMarkets =
    /\b(ipo|ipos|introduction(?:s)? en bourse|cac\s*40|sbf\s*120|euronext|nasdaq|nyse|sp\s*500|s&p\s*500|dax|ftse|bourse|boursier(?:e|s)?|marches?\s+financiers?|capitalisation|equity|equities|stock\s*market|actions?\s+cotees?|m&a|fusion(?:s)?[- ]acquisition(?:s)?|lbo|obligations?|dividende(?:s)?|cotation(?:s)?|prospectus|amf|valorisation\s+boursiere|souscription|roadshow)\b|上市|新股|股票|证券|资本市场|并购/.test(
      norm
    );

  const outputFormat = detectOutputFormat(norm);
  const { label: timeframeLabel, yearRange } = extractTimeframe(primary || fullText, lang);
  const entities = extractEntities(primary || fullText);
  const subject = cleanSubjectPhrase(usableTitle, promptText);

  return {
    subject,
    timeframeLabel,
    yearRange,
    outputFormat,
    entities,
    isCapitalMarkets,
    isPresentation: outputFormat === 'presentation',
    detectedDomainHint: isCapitalMarkets ? 'finance' : null,
  };
}

function docUrl(query: string): string {
  return `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;
}

function makeSub(params: {
  id: string;
  name: string;
  objective: string;
  deliverable: string;
  steps: string[];
  constraints: string[];
  weeks: [number, number];
  order: number;
  domain: SolarDomainKey;
  deadline: string;
  docName: string;
  keywords: string[];
  resources: Array<{ title: string; type: 'doc' | 'standard' | 'guide' | 'checklist'; queryOrUrl: string }>;
}): SubSphere {
  const sheet: SolarTaskSheet = {
    objective: params.objective,
    deliverable: params.deliverable,
    steps: params.steps,
    constraints: params.constraints,
    timeline: formatTimeline(params.weeks, 'fr'),
    criticalOrder: params.order,
    domain: params.domain,
    resources: params.resources,
  };
  return {
    id: params.id,
    name: params.name,
    description: params.objective,
    keywords: params.keywords,
    source: params.resources[0]?.title || 'Maestro Pur',
    url: params.resources[0]?.queryOrUrl || '',
    status: 'empty',
    workStatus: 'todo',
    dueDate: params.deadline,
    file: params.docName,
    rawContent: '',
    audit: null,
    taskSheet: sheet,
  };
}

export function buildCapitalMarketsBlueprint(
  ctx: PromptContext,
  deadline: string,
  lang: LangCode,
  documentNames: string[],
  documentsText: string,
  originalPrompt: string
): ProjectData {
  const stamp = Date.now().toString(36);
  const docName = documentNames[0] || '';
  const subj =
    ctx.subject ||
    (lang === 'en'
      ? 'Capital Markets & IPO Analysis'
      : lang === 'zh'
        ? '资本市场与 IPO 分析'
        : 'Analyse Boursière & IPO');
  const period =
    ctx.timeframeLabel ||
    (lang === 'en' ? '10 yrs' : lang === 'zh' ? '近 10 年' : 'période cible');
  const focusIndex = ctx.entities.find((e) =>
    /CAC|SBF|NASDAQ|NYSE|SP|S&P|DAX|FTSE|EURONEXT/i.test(e)
  ) || (lang === 'en' ? 'Target Index' : lang === 'zh' ? '目标指数' : 'indice cible');
  const topicTitle = ctx.yearRange
    ? `${subj} (${ctx.yearRange})`
    : subj;

  let order = 1;
  const tl = (weeks: [number, number]) => formatTimeline(weeks, lang);
  const makeLocalizedSub = (
    pIdx: number,
    sIdx: number,
    name: string,
    objective: string,
    deliverable: string,
    steps: string[],
    constraints: string[],
    weeks: [number, number],
    keywords: string[],
    resources: Array<{ title: string; type: 'doc' | 'standard' | 'guide' | 'checklist'; queryOrUrl: string }>
  ): SubSphere => {
    const sub = makeSub({
      id: `sub_pure_cm_${pIdx}_${sIdx}_${stamp}`,
      name,
      objective,
      deliverable,
      steps,
      constraints,
      weeks,
      order: order++,
      domain: 'finance',
      deadline,
      docName,
      keywords,
      resources,
    });
    sub.taskSheet!.timeline = tl(weeks);
    return sub;
  };

  const poles: Pole[] =
    lang === 'en'
      ? [
          {
            id: `pole_pure_cm_0_${stamp}`,
            name: `Scope & Criteria (${focusIndex})`,
            role: `Exact perimeter, eligibility rules & period (${period})`,
            weight: 16,
            progressPct: 0,
            dueDate: deadline,
            subSpheres: [
              makeLocalizedSub(
                0,
                0,
                `Universe & period (${period})`,
                `Define the exact sample of ${subj} over ${period}, distinguishing primary IPOs, spin-offs, and direct listings.`,
                `Master sample inclusion/exclusion criteria memo (${focusIndex}).`,
                [
                  `Lock start and end listing dates for ${period}.`,
                  `Separate true IPOs from dual listings, spin-offs, and index transfers.`,
                  `Document index membership history to avoid survivorship bias.`,
                ],
                ['Verify official listing dates on exchange records.', 'State clearly whether index entrants joined post-IPO.'],
                [1, 1],
                ['scope', focusIndex.toLowerCase(), 'ipo', 'criteria'],
                [
                  { title: 'Euronext — Historical IPO Archive', type: 'doc', queryOrUrl: 'https://live.euronext.com/' },
                  { title: `${focusIndex} IPO methodology guide`, type: 'guide', queryOrUrl: docUrl(`${focusIndex} IPO listing rules historical data`) },
                ]
              ),
              makeLocalizedSub(
                0,
                1,
                'Key KPIs & analytical framework',
                `Select comparable financial and market metrics: offer price, market cap at listing, gross proceeds, sector, and post-IPO returns.`,
                'Standardized KPI dictionary and calculation formulas.',
                [
                  'Define Day-1 pop, 1Y, 3Y, and 5Y cumulative returns.',
                  `Define excess return (alpha) relative to ${focusIndex} total return.`,
                  'Normalize proceeds and market caps to constant currency (EUR).',
                ],
                ['Adjust share prices for splits and dividends.', 'Use identical reference benchmarks across deals.'],
                [1, 2],
                ['kpi', 'alpha', 'valuation', 'methodology'],
                [
                  { title: 'IPO underpricing & long-run performance guide', type: 'guide', queryOrUrl: docUrl('IPO underpricing long run abnormal return methodology') },
                ]
              ),
            ],
          },
          {
            id: `pole_pure_cm_1_${stamp}`,
            name: 'Market Data & Sources',
            role: 'Primary filings, pricing history & data hygiene',
            weight: 18,
            progressPct: 0,
            dueDate: deadline,
            subSpheres: [
              makeLocalizedSub(
                1,
                0,
                'Prospectuses & primary filings',
                `Compile official listing prospectuses, AMF/regulator filings, pricing ranges, and gross capital raised for ${subj}.`,
                'Structured deal table (CSV/XLSX) with verified primary citations.',
                [
                  'Gather listing date, exchange segment, price range, and final offer price.',
                  'Record free float, greenshoe option, and bookrunner syndicate.',
                  'Link every deal row to its official prospectus or press release.',
                ],
                ['Prioritize primary regulatory filings over press summaries.', 'Cross-check proceeds vs shares issued.'],
                [2, 3],
                ['prospectus', 'data', 'amf', 'euronext'],
                [
                  { title: 'AMF — Regulated Information Database', type: 'standard', queryOrUrl: 'https://www.amf-france.org/' },
                  { title: 'Euronext — Equities & Listings', type: 'doc', queryOrUrl: docUrl(`Euronext ${focusIndex} IPO prospectus archive`) },
                ]
              ),
              makeLocalizedSub(
                1,
                1,
                'Historical prices & benchmark series',
                `Collect daily/monthly adjusted closes post-listing and matching ${focusIndex} benchmark series for ${period}.`,
                'Clean time-series dataset ready for charting and alpha calculation.',
                [
                  'Download adjusted closing prices at T0, T+1, T+30, 1Y, 3Y, 5Y.',
                  `Fetch matching ${focusIndex} Total Return index dates.`,
                  'Audit missing dates, ticker changes, and delistings.',
                ],
                ['Ensure dividend reinvestment consistency.', 'Flag acquired or delisted entities explicitly.'],
                [2, 3],
                ['prices', 'timeseries', 'benchmark'],
                [
                  { title: 'Yahoo Finance / Market Data Check', type: 'doc', queryOrUrl: docUrl(`${focusIndex} historical total return data`) },
                ]
              ),
            ],
          },
          {
            id: `pole_pure_cm_2_${stamp}`,
            name: 'Sector Trends & Macro Cycles',
            role: `IPO wave dynamics & macro drivers (${period})`,
            weight: 16,
            progressPct: 0,
            dueDate: deadline,
            subSpheres: [
              makeLocalizedSub(
                2,
                0,
                'Volume waves & macro regime',
                `Map deal count and total proceeds year-by-year across ${period} against interest rates, volatility, and inflation.`,
                'Annotated annual timeline linking IPO windows to macro shifts.',
                [
                  'Plot yearly deal count vs total EUR raised.',
                  'Overlay central bank rates, VIX/V2X volatility, and GDP shocks.',
                  'Highlight peak windows vs market freezes.',
                ],
                ['Separate deal size outliers from median trends.'],
                [3, 4],
                ['macro', 'cycles', 'rates', 'waves'],
                [
                  { title: 'ECB — Key Interest Rates & Data', type: 'standard', queryOrUrl: 'https://data.ecb.europa.eu/' },
                ]
              ),
              makeLocalizedSub(
                2,
                1,
                'Sector mix & comparative peers',
                `Break down listings by sector (tech, luxury, industry, healthcare, finance) and compare against broader peers (SBF120 / US).`,
                'Sector allocation chart and cross-market benchmark table.',
                [
                  'Group deals using ICB/GICS sector taxonomy.',
                  'Compare median valuation multiples (EV/EBITDA, P/E) across sectors.',
                  `Contrast ${focusIndex} depth vs European and US listing hubs.`,
                ],
                ['Document why few pure-play IPOs enter top blue-chip indices directly.'],
                [3, 5],
                ['sector', 'multiples', 'benchmark'],
                [
                  { title: 'ICB Sector Classification Guide', type: 'standard', queryOrUrl: docUrl('ICB sector classification standard equity analysis') },
                ]
              ),
            ],
          },
          {
            id: `pole_pure_cm_3_${stamp}`,
            name: 'Performance & Case Studies',
            role: 'Winners, laggards & post-IPO value drivers',
            weight: 18,
            progressPct: 0,
            dueDate: deadline,
            subSpheres: [
              makeLocalizedSub(
                3,
                0,
                'Post-IPO alpha & underpricing',
                `Compute Day-1 pop, 1Y, 3Y, and 5Y excess returns vs ${focusIndex} to quantify investor value creation.`,
                'Distribution chart of raw vs benchmark-adjusted returns.',
                [
                  'Calculate Day-1 return (open/close vs offer price).',
                  'Compute median and mean cumulative abnormal return (CAR).',
                  'Compare performance of PE-backed vs family-owned vs spin-off deals.',
                ],
                ['Report both median and mean to limit extreme-value distortion.'],
                [4, 5],
                ['alpha', 'car', 'underpricing', 'returns'],
                [
                  { title: 'IPO Performance Quant Analysis Checklist', type: 'checklist', queryOrUrl: docUrl('IPO cumulative abnormal return excel calculation') },
                ]
              ),
              makeLocalizedSub(
                3,
                1,
                'Deep-dive flagship case studies',
                'Select 3 to 4 illustrative deals (top performer, notable disappointment, recent benchmark listing) with concrete takeaways.',
                'Structured 1-page case study cards with valuation bridge & drivers.',
                [
                  'Summarize business model, equity story, and pricing multiple at IPO.',
                  'Explain post-listing execution, earnings revisions, and rerating.',
                  'Distill 3 transferable lessons for issuers and investors.',
                ],
                ['Cite exact offer dates, initial market cap, and current multiple.'],
                [4, 6],
                ['cases', 'story', 'drivers'],
                [
                  { title: 'Equity Research Case Study Template', type: 'guide', queryOrUrl: docUrl('equity research IPO case study slide structure') },
                ]
              ),
            ],
          },
          {
            id: `pole_pure_cm_4_${stamp}`,
            name: ctx.isPresentation ? 'Presentation Deck & Data-Viz' : 'Executive Report & Data-Viz',
            role: 'Storyline, charts, key takeaways & Q&A pack',
            weight: 18,
            progressPct: 0,
            dueDate: deadline,
            subSpheres: [
              makeLocalizedSub(
                4,
                0,
                'Executive storyline & slide flow',
                `Organize the ${ctx.isPresentation ? 'slide deck' : 'report'} in a crisp pyramid structure: thesis -> market facts -> sector insights -> case studies -> outlook.`,
                'Final outline (12-18 slides) with action titles and key numbers.',
                [
                  'Draft a sharp 1-sentence thesis answering the core question.',
                  'Write action-oriented slide titles summarizing each takeaway.',
                  'Balance dense analytical slides with clean synthesis cards.',
                ],
                ['Keep max 1 core message and 1 hero chart per slide.'],
                [5, 6],
                ['slides', 'storyline', 'narrative'],
                [
                  { title: 'Minto Pyramid Executive Slide Guide', type: 'guide', queryOrUrl: docUrl('Minto pyramid principle financial presentation slides') },
                ]
              ),
              makeLocalizedSub(
                4,
                1,
                'Charts, appendix & Q&A brief',
                'Produce publication-grade charts (timeline, proceeds bars, post-IPO return curves) plus an appendix for methodological questions.',
                'Exported visuals + ready-to-defend Q&A sheet.',
                [
                  'Standardize color palette, axis units, and source footnotes on every chart.',
                  'Add appendix table with the full deal list and formulas.',
                  'Prepare concise answers to the 5 toughest audience/jury questions.',
                ],
                ['Cite date & source underneath every single chart.'],
                [6, 7],
                ['dataviz', 'charts', 'faq'],
                [
                  { title: 'Financial Data-Viz Best Practices', type: 'checklist', queryOrUrl: docUrl('financial presentation chart design best practices') },
                ]
              ),
            ],
          },
          {
            id: `pole_pure_cm_5_${stamp}`,
            name: 'Audit, Bias Check & Rehearsal',
            role: 'Fact-checking, methodology audit & final delivery',
            weight: 14,
            progressPct: 0,
            dueDate: deadline,
            subSpheres: [
              makeLocalizedSub(
                5,
                0,
                'Data reconciliation & bias audit',
                'Cross-check every number, date, currency, and benchmark ratio against primary sources and verify zero survivorship or hindsight bias.',
                'Signed QA checklist covering figures, citations, and caveats.',
                [
                  'Re-verify top 10 figures directly against official prospectuses.',
                  'Confirm consistent EUR formatting and rounding across slides.',
                  'Document data limitations transparently in the appendix.',
                ],
                ['Zero unsourced numbers or mismatched periods allowed.'],
                [7, 7],
                ['audit', 'qa', 'citations'],
                [
                  { title: 'Fact-Checking Financial Decks Checklist', type: 'checklist', queryOrUrl: docUrl('financial analysis QA audit checklist citations') },
                ]
              ),
              makeLocalizedSub(
                5,
                1,
                'Timed rehearsal & backup export',
                'Run a timed dry run, refine transitions, and export clean PDF/PPTX copies with backup fonts.',
                'Delivery-ready PDF + PPTX pack and speaker timing notes.',
                [
                  'Rehearse end-to-end keeping a 20% time buffer for Q&A.',
                  'Export both editable PPTX and locked PDF backup.',
                  'Test readability on projector resolution.',
                ],
                ['Keep key takeaways under 30 seconds on the opening executive summary slide.'],
                [7, 8],
                ['rehearsal', 'delivery', 'export'],
                [
                  { title: 'Executive Presentation Rehearsal Guide', type: 'guide', queryOrUrl: docUrl('executive financial presentation rehearsal tips') },
                ]
              ),
            ],
          },
        ]
      : lang === 'zh'
        ? [
            {
              id: `pole_pure_cm_0_${stamp}`,
              name: `研究范围与口径（${focusIndex}）`,
              role: `明确样本边界、筛选标准与周期（${period}）`,
              weight: 16,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  0,
                  0,
                  `样本池与时间窗（${period}）`,
                  `界定「${subj}」在 ${period} 内的准确样本，区分首次公开发行、分拆上市与直接上市。`,
                  `样本纳入/剔除口径说明（${focusIndex}）。`,
                  [`锁定 ${period} 起止挂牌日期。`, '区分传统 IPO、双重上市与成分股调整。', '记录指数历史成分变动以规避幸存者偏差。'],
                  ['以交易所官方挂牌记录为准。', '明确标注上市后才纳入指数的案例。'],
                  [1, 1],
                  ['口径', focusIndex.toLowerCase(), 'ipo'],
                  [{ title: 'Euronext 官方挂牌数据库', type: 'doc', queryOrUrl: 'https://live.euronext.com/' }]
                ),
                makeLocalizedSub(
                  0,
                  1,
                  '核心指标与对标体系',
                  `确立可比指标：发行价、首发市值、募资规模、行业分类及上市后超额收益。`,
                  '标准化 KPI 词典与计算公式表。',
                  ['定义首日涨跌幅、1年/3年/5年累计收益。', `构建相对 ${focusIndex} 全收益指数的超额收益 (Alpha)。`, '统一货币口径为欧元并复权处理。'],
                  ['剔除拆股与分红带来的价格畸变。'],
                  [1, 2],
                  ['指标', 'alpha', '估值'],
                  [{ title: 'IPO 抑价与长期收益测算指南', type: 'guide', queryOrUrl: docUrl('IPO underpricing long run abnormal return methodology') }]
                ),
              ],
            },
            {
              id: `pole_pure_cm_1_${stamp}`,
              name: '市场数据与一手信源',
              role: '招股说明书、历史行情与数据清洗',
              weight: 18,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  1,
                  0,
                  '招股书与监管备案汇总',
                  `汇总「${subj}」官方招股书、定价区间、超额配售与保荐承销信息。`,
                  '带一手出处链接的结构化交易台账（CSV/XLSX）。',
                  ['采集上市日期、定价区间、最终发行价与流通股比例。', '核对总募资额与总发行股本勾稽关系。', '为每笔交易绑定官方监管公告链接。'],
                  ['优先采用交易所与监管机构一手文件。'],
                  [2, 3],
                  ['招股书', '数据', 'amf'],
                  [{ title: 'AMF 监管信息披露库', type: 'standard', queryOrUrl: 'https://www.amf-france.org/' }]
                ),
                makeLocalizedSub(
                  1,
                  1,
                  '历史收盘价与基准序列',
                  `采集上市后复权行情与同期 ${focusIndex} 基准序列。`,
                  '可直接绘图的清洗后时间序列数据集。',
                  ['提取 T0、T+1、T+30、1Y、3Y、5Y 复权收盘价。', '对齐交易日并排查代码变更或退市记录。'],
                  ['标明已并购或退市标的。'],
                  [2, 3],
                  ['行情', '时间序列', '基准'],
                  [{ title: '指数历史回报数据检索', type: 'doc', queryOrUrl: docUrl(`${focusIndex} historical total return data`) }]
                ),
              ],
            },
            {
              id: `pole_pure_cm_2_${stamp}`,
              name: '行业趋势与宏观周期',
              role: `发行浪潮与宏观驱动因素（${period}）`,
              weight: 16,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  2,
                  0,
                  '年度发行节奏与利率环境',
                  `按年份绘制发行数量与募资额，并叠加利率、通胀与波动率周期。`,
                  '宏观环境与 IPO 窗口联动时间轴图。',
                  ['统计各年度交易数量与募资总额。', '叠加央行基准利率与市场波动率指数。'],
                  ['区分超大单体项目对均值的拉动效应。'],
                  [3, 4],
                  ['宏观', '周期', '利率'],
                  [{ title: 'ECB 欧洲央行利率数据', type: 'standard', queryOrUrl: 'https://data.ecb.europa.eu/' }]
                ),
                makeLocalizedSub(
                  2,
                  1,
                  '行业结构与跨市场对标',
                  `按科技、奢侈品、工业、医疗、金融拆分，并与 SBF120/美股市场对比。`,
                  '行业占比图表与跨市场估值倍数组合表。',
                  ['按 ICB/GICS 标准归类行业。', '对比各行业首发 EV/EBITDA 与市盈率中位数。'],
                  ['说明蓝筹指数直接 IPO 样本稀缺的制度原因。'],
                  [3, 5],
                  ['行业', '估值倍数', '对标'],
                  [{ title: 'ICB 行业分类标准指南', type: 'standard', queryOrUrl: docUrl('ICB sector classification standard equity analysis') }]
                ),
              ],
            },
            {
              id: `pole_pure_cm_3_${stamp}`,
              name: '表现复盘与典型案例',
              role: '赢家输家对比与价值创造驱动',
              weight: 18,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  3,
                  0,
                  '首日表现与长期超额收益',
                  `测算相对 ${focusIndex} 的首日涨幅与 1Y/3Y/5Y 超额回报分布。`,
                  '原始回报 vs 基准超额回报分布图。',
                  ['计算首日收盘相对发行价涨跌幅。', '对比 PE 退出、家族企业与分拆上市样本均值与中位数。'],
                  ['同时汇报中位数与均值避免极端值误导。'],
                  [4, 5],
                  ['超额收益', '抑价', '回报'],
                  [{ title: 'IPO 异常收益核查清单', type: 'checklist', queryOrUrl: docUrl('IPO cumulative abnormal return excel calculation') }]
                ),
                makeLocalizedSub(
                  3,
                  1,
                  '标杆案例深度拆解',
                  '精选 3 至 4 个代表性案例（领涨标杆、承压案例、近期焦点）提炼经验。',
                  '一页式案例卡片与估值驱动拆解。',
                  ['梳理商业模式、股权故事与发行定价逻辑。', '复盘业绩兑现与估值重塑过程。'],
                  ['引用准确发行日与首发市值。'],
                  [4, 6],
                  ['案例', '估值驱动', '复盘'],
                  [{ title: '券商级案例演示模板', type: 'guide', queryOrUrl: docUrl('equity research IPO case study slide structure') }]
                ),
              ],
            },
            {
              id: `pole_pure_cm_4_${stamp}`,
              name: ctx.isPresentation ? '演示文稿与数据可视化' : '分析报告与数据可视化',
              role: '叙事结构、核心图表与答辩问答',
              weight: 18,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  4,
                  0,
                  '金字塔叙事与分页大纲',
                  `构建清晰逻辑：核心结论 → 市场全景 → 行业洞察 → 典型案例 → 趋势展望。`,
                  '12–18 页高管级大纲与结论式标题。',
                  ['用一句话凝练核心研究结论。', '每页标题直接呈现结论与关键数字。'],
                  ['每页聚焦一个核心观点与一张主图表。'],
                  [5, 6],
                  ['演示', '叙事', '大纲'],
                  [{ title: '金字塔原理演示结构指南', type: 'guide', queryOrUrl: docUrl('Minto pyramid principle financial presentation slides') }]
                ),
                makeLocalizedSub(
                  4,
                  1,
                  '出版级图表与高频 Q&A',
                  '统一配色、坐标单位与数据脚注，并准备评委可能追问的方法论附录。',
                  '成套高清图表 + 答辩 Q&A 速查卡。',
                  ['制作年度时间轴、募资柱状图与收益曲线。', '准备 5 个最关键质询问题的简明答复。'],
                  ['每张图表底部必须标注来源与截止日期。'],
                  [6, 7],
                  ['可视化', '图表', '问答'],
                  [{ title: '金融演示图表设计规范', type: 'checklist', queryOrUrl: docUrl('financial presentation chart design best practices') }]
                ),
              ],
            },
            {
              id: `pole_pure_cm_5_${stamp}`,
              name: '质检核对与演练交付',
              role: '事实核查、偏差审计与最终导出',
              weight: 14,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  5,
                  0,
                  '数据勾稽与偏差审计',
                  '对照一手信源逐项复核关键数字、日期、汇率与口径说明。',
                  '签署版 QA 核查清单与局限性声明。',
                  ['复核前 10 项核心指标与官方披露一致性。', '统一小数位、币种格式与四舍五入规则。'],
                  ['严禁出现无出处的估算数据。'],
                  [7, 7],
                  ['审计', '质检', '信源'],
                  [{ title: '财务演示事实核查清单', type: 'checklist', queryOrUrl: docUrl('financial analysis QA audit checklist citations') }]
                ),
                makeLocalizedSub(
                  5,
                  1,
                  '限时预演与备份导出',
                  '按正式时长演练，并导出可编辑 PPTX 与防乱码 PDF 备份。',
                  '终版交付包（PPTX + PDF + 讲稿要点）。',
                  ['预留 20% 时间应对现场问答。', '在大屏分辨率下实测字号与对比度。'],
                  ['开场执行摘要控制在 30 秒内直击要点。'],
                  [7, 8],
                  ['预演', '交付', '导出'],
                  [{ title: '高管汇报演练清单', type: 'guide', queryOrUrl: docUrl('executive financial presentation rehearsal tips') }]
                ),
              ],
            },
          ]
        : [
            {
              id: `pole_pure_cm_0_${stamp}`,
              name: `Cadrage & Périmètre (${focusIndex})`,
              role: `Critères d’éligibilité, méthodologie et période (${period})`,
              weight: 16,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  0,
                  0,
                  `Périmètre & période (${period})`,
                  `Définir exactement l’échantillon pour « ${subj} » sur ${period} : IPO directes, spin-offs, transferts de marché et entrées ultérieures dans l’indice.`,
                  `Note de cadrage méthodologique et critères d’inclusion/exclusion (${focusIndex}).`,
                  [
                    `Fixer les dates exactes de début et fin sur ${period}.`,
                    'Distinguer les véritables introductions en bourse des spin-offs et cotations secondaires.',
                    'Documenter l’historique de composition de l’indice pour éviter le biais de survivance.',
                  ],
                  ['Vérifier les dates officielles d’admission sur Euronext/AMF.', 'Préciser clairement les sociétés entrées dans l’indice après leur IPO.'],
                  [1, 1],
                  ['cadrage', focusIndex.toLowerCase(), 'ipo', 'perimetre'],
                  [
                    { title: 'Euronext — Archives officielles des introductions', type: 'doc', queryOrUrl: 'https://live.euronext.com/' },
                    { title: `Méthodologie des opérations IPO (${focusIndex})`, type: 'guide', queryOrUrl: docUrl(`${focusIndex} introductions en bourse méthodologie`) },
                  ]
                ),
                makeLocalizedSub(
                  0,
                  1,
                  'Indicateurs clés & benchmark',
                  `Arrêter les KPI comparables : prix d’offre, capitalisation à l’introduction, montant levé, secteur et performance post-IPO vs ${focusIndex}.`,
                  'Dictionnaire KPI normalisé avec formules de calcul.',
                  [
                    'Définir les rendements J+1, 1 mois, 1 an, 3 ans et 5 ans.',
                    `Choisir l’indice de référence (${focusIndex} dividendes réinvestis).`,
                    'Normaliser les montants levés en euros constants.',
                  ],
                  ['Ajuster les cours historiques des splits et dividendes.', 'Conserver le même benchmark sur toute la période.'],
                  [1, 2],
                  ['kpi', 'alpha', 'benchmark', 'valorisation'],
                  [
                    { title: 'Guide calcul rendement anormal (CAR) & underpricing', type: 'guide', queryOrUrl: docUrl('IPO underpricing long run abnormal return methodology') },
                  ]
                ),
              ],
            },
            {
              id: `pole_pure_cm_1_${stamp}`,
              name: 'Collecte & Sources de Marché',
              role: 'Prospectus officiels, cours historiques et qualité data',
              weight: 18,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  1,
                  0,
                  'Prospectus & opérations AMF',
                  `Rassembler les prospectus d’admission, fourchettes de prix, sursouscriptions et montants levés pour « ${subj} ».`,
                  'Base structurée des opérations (CSV/XLSX) avec liens sources primaires.',
                  [
                    'Relever date de cotation, compartiment, fourchette et prix final.',
                    'Noter le flottant, l’option de surallocation (greenshoe) et les banques introductrices.',
                    'Associer chaque ligne à son document officiel AMF ou communiqué Euronext.',
                  ],
                  ['Privilégier les sources réglementaires primaires aux résumés presse.', 'Vérifier la cohérence prix x titres émis = montant levé.'],
                  [2, 3],
                  ['prospectus', 'amf', 'euronext', 'donnees'],
                  [
                    { title: 'AMF — Base BDIF des informations réglementées', type: 'standard', queryOrUrl: 'https://www.amf-france.org/' },
                    { title: `Opérations ${focusIndex} / Euronext Paris`, type: 'doc', queryOrUrl: docUrl(`Euronext Paris ${focusIndex} IPO prospectus AMF`) },
                  ]
                ),
                makeLocalizedSub(
                  1,
                  1,
                  'Séries historiques & dividendes',
                  `Récupérer les cours ajustés post-introduction et la série totale de référence ${focusIndex} sur ${period}.`,
                  'Jeu de séries temporelles propre, prêt pour les graphiques.',
                  [
                    'Extraire les cours ajustés à J0, J+1, J+30, 1 an, 3 ans et 5 ans.',
                    `Aligner les dates avec ${focusIndex} Total Return.`,
                    'Identifier les retraits de cote, OPA ou fusions ultérieures.',
                  ],
                  ['Assurer la cohérence des dates et devises.', 'Signaler explicitement les sociétés radiées ou rachetées.'],
                  [2, 3],
                  ['cours', 'series', 'dividendes'],
                  [
                    { title: 'Historique de performance de l’indice', type: 'doc', queryOrUrl: docUrl(`${focusIndex} total return historical data`) },
                  ]
                ),
              ],
            },
            {
              id: `pole_pure_cm_2_${stamp}`,
              name: 'Analyse Sectorielle & Cycles',
              role: `Vagues d’introduction et contexte macro (${period})`,
              weight: 16,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  2,
                  0,
                  'Dynamique annuelle & macro',
                  `Cartographier le nombre d’IPO et les volumes levés année par année (${period}) face aux taux directeurs, à l’inflation et à la volatilité.`,
                  'Frise chronologique annotée reliant fenêtres IPO et chocs macro.',
                  [
                    'Tracer l’histogramme annuel (nombre d’opérations vs milliards levés).',
                    'Superposer les taux BCE, la volatilité (VCAC/V2X) et les chocs (2020, 2022...).',
                    'Identifier les années record et les périodes de gel du marché primaire.',
                  ],
                  ['Isoler les opérations géantes pour lire correctement la médiane.'],
                  [3, 4],
                  ['macro', 'taux', 'bce', 'cycles'],
                  [
                    { title: 'BCE — Séries taux directeurs & contexte macro', type: 'standard', queryOrUrl: 'https://data.ecb.europa.eu/' },
                  ]
                ),
                makeLocalizedSub(
                  2,
                  1,
                  'Poids sectoriel & comparaisons',
                  `Analyser la répartition sectorielle (industrie, tech, santé, finance, conso) et situer ${focusIndex} face au SBF120 et aux marchés US.`,
                  'Répartition sectorielle et tableau comparatif des multiples.',
                  [
                    'Classer chaque opération selon la nomenclature ICB/GICS.',
                    'Comparer les multiples médians d’introduction (EV/EBITDA, P/E).',
                    `Expliquer pourquoi peu de grandes IPO entrent directement dans ${focusIndex} (rôle du SBF120 et des transferts).`,
                  ],
                  ['Éviter les amalgames entre taille moyenne des IPO Paris et Nasdaq.'],
                  [3, 5],
                  ['secteurs', 'multiples', 'sbf120'],
                  [
                    { title: 'Classification sectorielle ICB', type: 'standard', queryOrUrl: docUrl('ICB sector classification standard equity analysis') },
                  ]
                ),
              ],
            },
            {
              id: `pole_pure_cm_3_${stamp}`,
              name: 'Performance & Études de Cas',
              role: 'Alpha post-IPO, réussites et facteurs clés',
              weight: 18,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  3,
                  0,
                  'Alpha post-IPO & décote J+1',
                  `Mesurer la réaction initiale (J+1) puis la création de valeur relative face à ${focusIndex} à 1 an, 3 ans et 5 ans.`,
                  'Distribution des performances brutes et ajustées du marché.',
                  [
                    'Calculer le rendement initial (ouverture/clôture J+1 vs prix d’offre).',
                    'Estimer la performance médiane et moyenne ajustée du benchmark.',
                    'Segmenter par type de vendeur (fonds PE, groupe familial, État, spin-off).',
                  ],
                  ['Présenter moyenne ET médiane pour neutraliser les valeurs extrêmes.'],
                  [4, 5],
                  ['alpha', 'underpricing', 'rendement'],
                  [
                    { title: 'Checklist analyse performance post-IPO', type: 'checklist', queryOrUrl: docUrl('IPO cumulative abnormal return excel calculation') },
                  ]
                ),
                makeLocalizedSub(
                  3,
                  1,
                  'Études de cas emblématiques',
                  'Détailler 3 à 4 dossiers représentatifs (succès boursier, déception post-IPO, opération de référence) pour incarner la présentation.',
                  'Fiches de synthèse 1 page par cas avec leviers explicatifs.',
                  [
                    'Résumer equity story, flottant, multiple d’entrée et taille levée.',
                    'Analyser l’exécution opérationnelle et la réévaluation post-cotation.',
                    'Tirer 3 enseignements concrets pour les émetteurs et investisseurs.',
                  ],
                  ['Citer les dates, capitalisations et performances chiffrées exactes.'],
                  [4, 6],
                  ['cas', 'equity story', 'analyse'],
                  [
                    { title: 'Structure de slide étude de cas finance', type: 'guide', queryOrUrl: docUrl('equity research IPO case study slide structure') },
                  ]
                ),
              ],
            },
            {
              id: `pole_pure_cm_4_${stamp}`,
              name: ctx.isPresentation ? 'Présentation & Data-Viz' : 'Synthèse & Data-Viz',
              role: 'Fil conducteur exécutif, graphiques et FAQ jury',
              weight: 18,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  4,
                  0,
                  'Scénario & plan des slides',
                  `Bâtir un récit clair en pyramide inversée : thèse clé → dynamique de marché (${period}) → secteurs → cas d’étude → perspectives.`,
                  `Plan détaillé (12 à 18 slides) avec titres-conclusions chiffrés.`,
                  [
                    'Formuler la réponse centrale en une phrase dès la slide de synthèse.',
                    'Rédiger des titres d’action portant le message chiffré de chaque slide.',
                    'Alterner graphiques forts, tableaux synthétiques et focus cas.',
                  ],
                  ['Limiter à 1 message clé et 1 graphique principal par slide.'],
                  [5, 6],
                  ['slides', 'presentation', 'storyline'],
                  [
                    { title: 'Méthode pyramide de Minto (slides finance)', type: 'guide', queryOrUrl: docUrl('Minto pyramid principle financial presentation slides') },
                  ]
                ),
                makeLocalizedSub(
                  4,
                  1,
                  'Graphiques clés & annexe Q&A',
                  'Produire des visuels propres (frise, histogrammes, courbes post-IPO) et anticiper les questions techniques du jury/public.',
                  'Pack de graphiques sourcés + fiche FAQ méthodologique.',
                  [
                    'Harmoniser palette de couleurs, unités et légendes sur tous les visuels.',
                    'Ajouter une slide annexe listant les opérations et formules.',
                    'Préparer des réponses courtes aux 5 questions les plus probables.',
                  ],
                  ['Indiquer source et date d’arrêté sous chaque graphique.'],
                  [6, 7],
                  ['graphiques', 'dataviz', 'faq'],
                  [
                    { title: 'Bonnes pratiques graphiques financiers', type: 'checklist', queryOrUrl: docUrl('financial presentation chart design best practices') },
                  ]
                ),
              ],
            },
            {
              id: `pole_pure_cm_5_${stamp}`,
              name: 'Audit Qualité & Répétition',
              role: 'Vérification des sources, biais et livraison finale',
              weight: 14,
              progressPct: 0,
              dueDate: deadline,
              subSpheres: [
                makeLocalizedSub(
                  5,
                  0,
                  'Audit chiffré & biais de méthode',
                  'Recouper chaque chiffre clé, date, devise et ratio avec les sources officielles et documenter les limites de l’échantillon.',
                  'Checklist QA validée (sources, arrondis, cohérence inter-slides).',
                  [
                    'Revérifier les 10 chiffres majeurs face aux prospectus officiels.',
                    'Contrôler la cohérence des pourcentages, devises et dates d’arrêté.',
                    'Assumer clairement en annexe les biais potentiels et exclusions.',
                  ],
                  ['Zéro chiffre non sourcé dans le support final.'],
                  [7, 7],
                  ['audit', 'sources', 'qualite'],
                  [
                    { title: 'Checklist QA présentations financières', type: 'checklist', queryOrUrl: docUrl('financial analysis QA audit checklist citations') },
                  ]
                ),
                makeLocalizedSub(
                  5,
                  1,
                  'Répétition chronométrée & export',
                  'Tester le déroulé oral dans le temps imparti et préparer les exports de secours (PPTX éditable + PDF figé).',
                  'Support final prêt à présenter (PPTX + PDF + notes orales).',
                  [
                    'Répéter en conservant 20 % de marge pour les questions.',
                    'Exporter une version PDF de sécurité pour éviter tout souci de police.',
                    'Vérifier la lisibilité des graphiques sur grand écran.',
                  ],
                  ['Tenir l’introduction et la synthèse exécutive en moins de 30 secondes.'],
                  [7, 8],
                  ['repetition', 'oral', 'export'],
                  [
                    { title: 'Guide de répétition pour présentation executive', type: 'guide', queryOrUrl: docUrl('executive financial presentation rehearsal tips') },
                  ]
                ),
              ],
            },
          ];

  const edges: SpatialEdge[] = [
    { id: 'edge_cm_0_1', fromId: poles[0].id, toId: poles[1].id, label: lang === 'en' ? 'Scope' : lang === 'zh' ? '口径' : 'Périmètre', kind: 'logical' },
    { id: 'edge_cm_1_2', fromId: poles[1].id, toId: poles[2].id, label: lang === 'en' ? 'Data' : lang === 'zh' ? '数据' : 'Données', kind: 'logical' },
    { id: 'edge_cm_1_3', fromId: poles[1].id, toId: poles[3].id, label: lang === 'en' ? 'Series' : lang === 'zh' ? '序列' : 'Séries', kind: 'logical' },
    { id: 'edge_cm_2_4', fromId: poles[2].id, toId: poles[4].id, label: lang === 'en' ? 'Insights' : lang === 'zh' ? '洞察' : 'Tendances', kind: 'logical' },
    { id: 'edge_cm_3_4', fromId: poles[3].id, toId: poles[4].id, label: lang === 'en' ? 'Cases' : lang === 'zh' ? '案例' : 'Cas clés', kind: 'logical' },
    { id: 'edge_cm_4_5', fromId: poles[4].id, toId: poles[5].id, label: lang === 'en' ? 'QA' : lang === 'zh' ? '质检' : 'Audit QA', kind: 'logical' },
  ];

  const risks: ProjectRiskItem[] =
    lang === 'en'
      ? [
          {
            id: 'risk_cm_0',
            label: `Survivorship & index-entry bias (${focusIndex})`,
            severity: 'high',
            mitigation: 'State explicitly which deals were IPOs directly vs subsequent index entrants and include delisted peers.',
          },
          {
            id: 'risk_cm_1',
            label: 'Inconsistent price adjustment (dividends/splits)',
            severity: 'medium',
            mitigation: 'Use adjusted Total Return series consistently for both deals and the benchmark.',
          },
          {
            id: 'risk_cm_2',
            label: 'Overloaded slides obscuring the main thesis',
            severity: 'medium',
            mitigation: 'Keep 1 message per slide and move raw deal tables to the appendix.',
          },
        ]
      : lang === 'zh'
        ? [
            {
              id: 'risk_cm_0',
              label: `幸存者偏差与成分股变更偏差（${focusIndex}）`,
              severity: 'high',
              mitigation: '明确区分直接 IPO 与后续调入指数案例，并保留退市/被并购样本记录。',
            },
            {
              id: 'risk_cm_1',
              label: '复权口径不一致（分红/拆股）',
              severity: 'medium',
              mitigation: '个股与基准指数统一采用全收益复权序列。',
            },
            {
              id: 'risk_cm_2',
              label: '单页信息过载削弱核心结论',
              severity: 'medium',
              mitigation: '每页只讲一个核心结论，明细大表移至附录。',
            },
          ]
        : [
            {
              id: 'risk_cm_0',
              label: `Biais de survivance et périmètre ${focusIndex}`,
              severity: 'high',
              mitigation: 'Distinguer explicitement les vraies IPO des entrées ultérieures dans l’indice et inclure les retraits de cote.',
            },
            {
              id: 'risk_cm_1',
              label: 'Incohérence de retraitement dividendes / splits',
              severity: 'medium',
              mitigation: 'Utiliser exclusivement des séries ajustées (Total Return) pour les titres et le benchmark.',
            },
            {
              id: 'risk_cm_2',
              label: 'Surcharge visuelle masquant la thèse clé',
              severity: 'medium',
              mitigation: 'Limiter chaque slide à 1 message + 1 graphique et placer les tableaux complets en annexe.',
            },
          ];

  const resources: ProjectResourceItem[] =
    lang === 'en'
      ? [
          { id: 'res_cm_0', role: 'Lead Analyst (Data & KPIs)', allocation: '40%' },
          { id: 'res_cm_1', role: 'Market Research (Filings & Cases)', allocation: '35%' },
          { id: 'res_cm_2', role: 'Editorial & Slide Design', allocation: '25%' },
        ]
      : lang === 'zh'
        ? [
            { id: 'res_cm_0', role: '量化与数据分析', allocation: '40%' },
            { id: 'res_cm_1', role: '招股书与案例研究', allocation: '35%' },
            { id: 'res_cm_2', role: '叙事设计与演示排版', allocation: '25%' },
          ]
        : [
            { id: 'res_cm_0', role: 'Analyste Data & Benchmarks', allocation: '40%' },
            { id: 'res_cm_1', role: 'Recherche Prospectus & Cas', allocation: '35%' },
            { id: 'res_cm_2', role: 'Synthèse & Design Slides', allocation: '25%' },
          ];

  const executiveSummary =
    lang === 'en'
      ? `Institutional-grade roadmap for "${topicTitle}": scoping (${focusIndex}, ${period}), primary regulatory data, macro & sector cycles, post-IPO alpha & flagship cases, executive deck, and final QA audit.`
      : lang === 'zh'
        ? `「${topicTitle}」高管级执行体系：范围与口径（${focusIndex} · ${period}）、一手监管数据、宏观与行业周期、超额收益与典型案例、演示文稿可视化及最终质检。`
        : `Feuille de route structurée pour « ${topicTitle} » : cadrage méthodologique (${focusIndex}, ${period}), collecte des prospectus officiels, analyse sectorielle et cycles macro, performance post-IPO et cas clés, support de présentation et audit qualité final.`;

  const compiledFrom = [originalPrompt.trim() ? 'prompt' : '', ...documentNames]
    .filter(Boolean)
    .join(', ');

  return {
    title: topicTitle,
    domain: `${
      lang === 'en'
        ? 'Capital Markets & IPO'
        : lang === 'zh'
          ? '资本市场与 IPO'
          : 'Finance & Marchés'
    } · ${poles.length} ${lang === 'en' ? 'planets' : lang === 'zh' ? '颗行星' : 'planètes'}`,
    analysisMode: 'heuristic',
    workspaceProfile: 'projet',
    isComptaMode: false,
    isStudyMode: false,
    poles,
    edges,
    importedPlanText: documentsText.slice(0, 12000),
    projectMeta: {
      template: 'research',
      objective: originalPrompt.trim() || topicTitle,
      deadline,
      executiveSummary,
      risks,
      resources,
      workingNotes: documentsText.slice(0, 6000),
      domainKey: 'finance',
      compiledFrom: compiledFrom || 'maestro-pure',
    },
  };
}

/**
 * Enriches any generic domain matrix blueprint with the user's actual subject,
 * timeframe, extracted entities, and optional presentation planet when the
 * user skips AI setup and runs Maestro Pur.
 */
export function contextualizeBlueprintWithPrompt(
  base: ProjectData,
  ctx: PromptContext,
  lang: LangCode,
  deadline: string
): ProjectData {
  if (!ctx.subject && !ctx.timeframeLabel && !ctx.isPresentation) {
    return base;
  }

  const stamp = Date.now().toString(36);
  const tag = [ctx.subject, ctx.timeframeLabel].filter(Boolean).join(' · ');
  const entityNote = ctx.entities.length > 0 ? ctx.entities.join(', ') : '';
  const updatedTitle =
    ctx.subject
      ? ctx.yearRange && !ctx.subject.includes(ctx.yearRange)
        ? `${ctx.subject} (${ctx.yearRange})`
        : ctx.subject
      : base.title;

  const updatedPoles = base.poles.map((pole, pIdx) => {
    if (pIdx === 0 && tag) {
      const updatedSubs = pole.subSpheres.map((s, sIdx) => {
        if (sIdx === 0 && s.taskSheet) {
          const suffix =
            lang === 'en'
              ? ` Focus: ${tag}${entityNote ? ` (${entityNote})` : ''}.`
              : lang === 'zh'
                ? ` 聚焦：${tag}${entityNote ? `（${entityNote}）` : ''}。`
                : ` Focus : ${tag}${entityNote ? ` (${entityNote})` : ''}.`;
          return {
            ...s,
            description: `${s.description}${suffix}`,
            taskSheet: {
              ...s.taskSheet,
              objective: `${s.taskSheet.objective}${suffix}`,
            },
          };
        }
        return s;
      });
      return {
        ...pole,
        role:
          lang === 'en'
            ? `${pole.role} · ${ctx.timeframeLabel || ctx.subject}`
            : lang === 'zh'
              ? `${pole.role} · ${ctx.timeframeLabel || ctx.subject}`
              : `${pole.role} · ${ctx.timeframeLabel || ctx.subject}`,
        subSpheres: updatedSubs,
      };
    }
    return pole;
  });

  // Add a dedicated Presentation & Data-Viz planet when the user asked for a presentation and none exists yet
  const hasDeckPole = updatedPoles.some((p) =>
    /(present|slide|deck|soutenance|diapo|演示|汇报|答辩)/i.test(p.name)
  );
  if (ctx.isPresentation && !hasDeckPole && updatedPoles.length < 7) {
    const deckPole: Pole = {
      id: `pole_pure_deck_${stamp}`,
      name:
        lang === 'en'
          ? 'Presentation Deck & Q&A'
          : lang === 'zh'
            ? '演示文稿与问答'
            : 'Présentation & Soutenance',
      role:
        lang === 'en'
          ? `Executive deck, visuals & defense for ${ctx.subject || updatedTitle}`
          : lang === 'zh'
            ? `「${ctx.subject || updatedTitle}」演示结构与问答准备`
            : `Support visuel, synthèse et questions jury (${ctx.subject || updatedTitle})`,
      weight: 16,
      progressPct: 0,
      dueDate: deadline,
      subSpheres: [
        {
          id: `sub_pure_deck_0_${stamp}`,
          name:
            lang === 'en'
              ? 'Storyline & slide outline'
              : lang === 'zh'
                ? '叙事结构与页面大纲'
                : 'Plan narratif & slides clés',
          description:
            lang === 'en'
              ? `Structure a clear slide flow for "${updatedTitle}".`
              : lang === 'zh'
                ? `为「${updatedTitle}」规划清晰的演示逻辑。`
                : `Structurer un fil conducteur percutant pour « ${updatedTitle} ».`,
          keywords: ['presentation', 'slides', 'storyline'],
          source: 'Maestro Pur',
          url: docUrl('executive presentation pyramid structure'),
          status: 'empty',
          workStatus: 'todo',
          dueDate: deadline,
          file: '',
          rawContent: '',
          audit: null,
          taskSheet: {
            objective:
              lang === 'en'
                ? `Organize key takeaways and visual sequence for "${updatedTitle}".`
                : lang === 'zh'
                  ? `组织「${updatedTitle}」的核心结论与页面顺序。`
                  : `Organiser les messages clés et l’enchaînement visuel pour « ${updatedTitle} ».`,
            deliverable:
              lang === 'en'
                ? 'Annotated slide deck outline (10-16 slides).'
                : lang === 'zh'
                  ? '带结论标题的演示大纲（10–16 页）。'
                  : 'Plan détaillé de 10 à 16 slides avec titres-conclusions.',
            steps:
              lang === 'en'
                ? ['Write the 1-sentence core thesis.', 'Draft action titles for each slide.', 'Assign one hero visual or metric per slide.']
                : lang === 'zh'
                  ? ['提炼一句话核心观点。', '为每页编写结论式标题。', '为每页配置一张核心图表或指标卡。']
                  : ['Formuler la thèse centrale en une phrase.', 'Rédiger un titre-conclusion par slide.', 'Associer un visuel fort ou chiffre clé par écran.'],
            constraints:
              lang === 'en'
                ? ['One main takeaway per slide.', 'Verify every figure before design lock.']
                : lang === 'zh'
                  ? ['每页聚焦一个核心观点。', '定稿前核验全部数据出处。']
                  : ['Un message principal par slide.', 'Sourcer et vérifier chaque chiffre clé.'],
            timeline: formatTimeline([5, 7], lang),
            criticalOrder: 90,
            domain: base.projectMeta?.domainKey || 'general',
            resources: [
              {
                title: lang === 'en' ? 'Executive Slide Structure Guide' : lang === 'zh' ? '高管演示结构指南' : 'Guide structure de présentation executive',
                type: 'guide',
                queryOrUrl: docUrl('executive presentation pyramid structure'),
              },
            ],
          },
        },
        {
          id: `sub_pure_deck_1_${stamp}`,
          name:
            lang === 'en'
              ? 'Charts, rehearsal & Q&A'
              : lang === 'zh'
                ? '图表校验与演练问答'
                : 'Graphiques, répétition & FAQ',
          description:
            lang === 'en'
              ? 'Finalize visuals, timing, and backup PDF export.'
              : lang === 'zh'
                ? '完成图表美化、限时预演与 PDF 备份。'
                : 'Finaliser les graphiques, le timing oral et la sauvegarde PDF.',
          keywords: ['dataviz', 'rehearsal', 'qa'],
          source: 'Maestro Pur',
          url: docUrl('presentation rehearsal Q&A checklist'),
          status: 'empty',
          workStatus: 'todo',
          dueDate: deadline,
          file: '',
          rawContent: '',
          audit: null,
          taskSheet: {
            objective:
              lang === 'en'
                ? `Polish data visuals and prepare answers for "${updatedTitle}".`
                : lang === 'zh'
                  ? `打磨可视化图表并准备「${updatedTitle}」高频问答。`
                  : `Finaliser les graphiques et préparer les questions sur « ${updatedTitle} ».`,
            deliverable:
              lang === 'en'
                ? 'Final PPTX/PDF deck + Q&A preparation card.'
                : lang === 'zh'
                  ? '终版 PPTX/PDF 与答辩 Q&A 备查卡。'
                  : 'Support final PPTX/PDF et fiche FAQ de soutenance.',
            steps:
              lang === 'en'
                ? ['Check units, sources, and color contrast.', 'List the 5 toughest questions and concise answers.', 'Do a timed rehearsal with Q&A buffer.']
                : lang === 'zh'
                  ? ['核对单位、信源与对比度。', '梳理 5 个关键追问与简洁答复。', '按正式时长预演并留出问答缓冲。']
                  : ['Contrôler unités, sources et lisibilité.', 'Préparer 5 réponses courtes aux questions clés.', 'Répéter en gardant 20 % de marge pour les échanges.'],
            constraints:
              lang === 'en'
                ? ['Always export a locked PDF backup.']
                : lang === 'zh'
                  ? ['务必导出防乱码 PDF 备份。']
                  : ['Toujours prévoir un export PDF de secours.'],
            timeline: formatTimeline([7, 8], lang),
            criticalOrder: 91,
            domain: base.projectMeta?.domainKey || 'general',
            resources: [
              {
                title: lang === 'en' ? 'Presentation QA Checklist' : lang === 'zh' ? '演示验收清单' : 'Checklist QA présentation',
                type: 'checklist',
                queryOrUrl: docUrl('presentation rehearsal Q&A checklist'),
              },
            ],
          },
        },
      ],
    };
    updatedPoles.push(deckPole);
  }

  const updatedEdges: SpatialEdge[] = [];
  for (let i = 0; i < updatedPoles.length - 1; i++) {
    updatedEdges.push({
      id: `edge_pure_seq_${i}`,
      fromId: updatedPoles[i].id,
      toId: updatedPoles[i + 1].id,
      label: lang === 'en' ? 'Sequence' : lang === 'zh' ? '关键路径' : 'Séquence',
      kind: 'logical',
    });
  }

  const contextLead =
    lang === 'en'
      ? `Maestro Pur blueprint tailored to "${updatedTitle}"${ctx.timeframeLabel ? ` (${ctx.timeframeLabel})` : ''}${entityNote ? ` · Key focus: ${entityNote}` : ''}. `
      : lang === 'zh'
        ? `纯粹 Maestro 为「${updatedTitle}」定制的方案${ctx.timeframeLabel ? `（${ctx.timeframeLabel}）` : ''}${entityNote ? ` · 核心要素：${entityNote}` : ''}。`
        : `Architecture Maestro Pur adaptée à « ${updatedTitle} »${ctx.timeframeLabel ? ` (${ctx.timeframeLabel})` : ''}${entityNote ? ` · Repères : ${entityNote}` : ''}. `;

  const baseDomainLabel = (base.domain || '').split('·')[0].trim() || 'Maestro Pur';
  return {
    ...base,
    title: updatedTitle,
    domain: `${baseDomainLabel} · ${updatedPoles.length} ${
      lang === 'en' ? 'planets' : lang === 'zh' ? '颗行星' : 'planètes'
    }`,
    poles: updatedPoles,
    edges: updatedEdges,
    projectMeta: base.projectMeta
      ? {
          ...base.projectMeta,
          executiveSummary: `${contextLead}${base.projectMeta.executiveSummary}`,
        }
      : undefined,
  };
}
