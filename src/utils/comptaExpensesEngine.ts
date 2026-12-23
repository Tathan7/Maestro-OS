import type { LangCode } from '../types/maestro';
import {
  cleanNormalizedText,
  decodeBufferSafely,
  extractBalanceRows,
  extractTextFromAnyFile,
} from './fileExtractor';
import { getActiveAiBadgeLabel, loadAiConfig } from './aiProviderConfig';

export type ComptaPrivacyMode = 'local_airgap' | 'pii_anonymized';

export type ExpenseStatus =
  | 'to_verify'
  | 'exception'
  | 'approved'
  | 'needs_receipt'
  | 'rejected';

export type ExpenseComplianceKind = 'compliant' | 'exception_needed' | 'duplicate';

export type ExpenseCategory =
  | 'Repas'
  | 'Transport'
  | 'Hébergement'
  | 'Logiciel'
  | 'Fournitures'
  | 'Honoraires'
  | 'Autre';

export interface ExpenseRule {
  id: string;
  label: string;
  category: ExpenseCategory | 'all';
  maxAmountTTC: number;
  requireReceiptAbove: number;
  vatRecoverable: boolean;
  softFlexible: boolean;
}

export interface ExpensePrecedent {
  id: string;
  vendorPattern: string;
  category: ExpenseCategory;
  maxExceptionTTC: number;
  rationale: string;
  createdAt: string;
}

export interface ExpenseReceiptItem {
  id: string;
  originalFileName: string;
  standardizedFileName: string;
  monthFolder: string;
  costCenter: string;
  date: string;
  vendor: string;
  category: ExpenseCategory;
  amountHT: number;
  vatAmount: number;
  amountTTC: number;
  vatRate: number;
  currency: string;
  hasReceiptFile: boolean;
  extractedSource: 'tesseract_ocr' | 'pdf_local' | 'csv_bank' | 'manual';
  rawExtractedSnippet: string;
  status: ExpenseStatus;
  humanDecisionNote: string;
  employeeName: string;
  ibanOrRef: string;
  createdAt: string;
}

export interface ExpenseEvaluationResult {
  compliance: ExpenseComplianceKind;
  reasons: string[];
  vatRecoverable: boolean;
  matchedPrecedent: ExpensePrecedent | null;
  duplicateOfId: string | null;
}

export interface PiiTokenReplacement {
  token: string;
  original: string;
}

const STORAGE_KEYS = {
  expenses: 'maestro_compta_expenses_v1',
  rules: 'maestro_compta_rules_v1',
  precedents: 'maestro_compta_precedents_v1',
  privacy: 'maestro_compta_privacy_v1',
};

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Repas',
  'Transport',
  'Hébergement',
  'Logiciel',
  'Fournitures',
  'Honoraires',
  'Autre',
];

export const COST_CENTERS = [
  'Commercial',
  'Direction',
  'Tech / R&D',
  'Administration',
];

export const DEFAULT_EXPENSE_RULES: ExpenseRule[] = [
  {
    id: 'rule_meals',
    label: 'Plafond repas & restauration',
    category: 'Repas',
    maxAmountTTC: 35,
    requireReceiptAbove: 10,
    vatRecoverable: true,
    softFlexible: true,
  },
  {
    id: 'rule_transport',
    label: 'Transport & déplacements pros',
    category: 'Transport',
    maxAmountTTC: 220,
    requireReceiptAbove: 15,
    vatRecoverable: false,
    softFlexible: true,
  },
  {
    id: 'rule_hotel',
    label: 'Hébergement déplacement',
    category: 'Hébergement',
    maxAmountTTC: 180,
    requireReceiptAbove: 0,
    vatRecoverable: false,
    softFlexible: true,
  },
  {
    id: 'rule_software',
    label: 'Licences & SaaS',
    category: 'Logiciel',
    maxAmountTTC: 250,
    requireReceiptAbove: 0,
    vatRecoverable: true,
    softFlexible: false,
  },
  {
    id: 'rule_global',
    label: 'Justificatif obligatoire seuil général',
    category: 'all',
    maxAmountTTC: 500,
    requireReceiptAbove: 25,
    vatRecoverable: true,
    softFlexible: true,
  },
];

export const SAMPLE_DEMO_EXPENSES: ExpenseReceiptItem[] = [
  {
    id: 'exp_demo_1',
    originalFileName: 'note_restaurant_client_lyon.pdf',
    standardizedFileName: '2026-12-11_Brasserie_Nord_Repas_64.80EUR.pdf',
    monthFolder: '2026-12',
    costCenter: 'Commercial',
    date: '2026-12-11',
    vendor: 'Brasserie Nord',
    category: 'Repas',
    amountHT: 58.91,
    vatAmount: 5.89,
    amountTTC: 64.8,
    vatRate: 10,
    currency: '€',
    hasReceiptFile: true,
    extractedSource: 'pdf_local',
    rawExtractedSnippet:
      'Brasserie Nord - Déjeuner client Lyon - Total TTC 64,80 EUR dont TVA 10% 5,89 EUR - Facture FAC-2026-8841 - Camille Laurent',
    status: 'to_verify',
    humanDecisionNote: '',
    employeeName: 'Camille Laurent',
    ibanOrRef: 'FAC-2026-8841',
    createdAt: '2026-12-11T13:45:00.000Z',
  },
  {
    id: 'exp_demo_2',
    originalFileName: 'sncf_paris_lyon_tgv.png',
    standardizedFileName: '2026-12-10_SNCF_Voyageurs_Transport_142.00EUR.pdf',
    monthFolder: '2026-12',
    costCenter: 'Commercial',
    date: '2026-12-10',
    vendor: 'SNCF Voyageurs',
    category: 'Transport',
    amountHT: 142.0,
    vatAmount: 0,
    amountTTC: 142.0,
    vatRate: 0,
    currency: '€',
    hasReceiptFile: true,
    extractedSource: 'tesseract_ocr',
    rawExtractedSnippet:
      'SNCF Voyageurs - Billet TGV INOUI Paris Gare de Lyon -> Lyon Part-Dieu - 142,00 EUR (TVA transport non récupérable)',
    status: 'to_verify',
    humanDecisionNote: '',
    employeeName: 'Camille Laurent',
    ibanOrRef: 'TGV-991042',
    createdAt: '2026-12-10T08:15:00.000Z',
  },
  {
    id: 'exp_demo_3',
    originalFileName: 'ticket_parking_flou.jpg',
    standardizedFileName: '2026-12-09_Indigo_Parking_Transport_32.40EUR.pdf',
    monthFolder: '2026-12',
    costCenter: 'Direction',
    date: '2026-12-09',
    vendor: 'Indigo Parking',
    category: 'Transport',
    amountHT: 27.0,
    vatAmount: 5.4,
    amountTTC: 32.4,
    vatRate: 20,
    currency: '€',
    hasReceiptFile: false,
    extractedSource: 'csv_bank',
    rawExtractedSnippet:
      'CB INDIGO PARKING 09/12/2026 32,40 EUR - Ligne relevé bancaire sans justificatif lisible',
    status: 'needs_receipt',
    humanDecisionNote: '',
    employeeName: 'Marc Delacroix',
    ibanOrRef: 'CB-4972-8812',
    createdAt: '2026-12-09T18:20:00.000Z',
  },
];

export function loadPrivacyMode(): ComptaPrivacyMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.privacy);
    if (raw === 'pii_anonymized' || raw === 'local_airgap') return raw;
  } catch {
    // Ignore storage issues
  }
  return 'local_airgap';
}

export function savePrivacyMode(mode: ComptaPrivacyMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.privacy, mode);
  } catch {
    // Ignore
  }
}

export function loadExpenseItems(): ExpenseReceiptItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.expenses);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed as ExpenseReceiptItem[];
    }
  } catch {
    // Ignore
  }
  return [];
}

export function saveExpenseItems(items: ExpenseReceiptItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.expenses, JSON.stringify(items));
  } catch {
    // Ignore
  }
}

export function loadExpenseRules(): ExpenseRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.rules);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as ExpenseRule[];
      }
    }
  } catch {
    // Ignore
  }
  return DEFAULT_EXPENSE_RULES;
}

export function saveExpenseRules(rules: ExpenseRule[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.rules, JSON.stringify(rules));
  } catch {
    // Ignore
  }
}

export function loadExpensePrecedents(): ExpensePrecedent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.precedents);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed as ExpensePrecedent[];
    }
  } catch {
    // Ignore
  }
  return [];
}

export function saveExpensePrecedents(precedents: ExpensePrecedent[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.precedents, JSON.stringify(precedents));
  } catch {
    // Ignore
  }
}

function sanitizeFilenameToken(raw: string): string {
  return (
    raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28) || 'Fournisseur'
  );
}

function currencyCodeFromSymbol(cur: string): string {
  switch (cur) {
    case '$':
      return 'USD';
    case '£':
      return 'GBP';
    case 'CHF':
      return 'CHF';
    case '¥':
      return 'CNY';
    default:
      return 'EUR';
  }
}

export function buildStandardizedExpenseName(item: {
  date: string;
  vendor: string;
  category: ExpenseCategory;
  amountTTC: number;
  currency: string;
}): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(item.date)
    ? item.date
    : new Date().toISOString().slice(0, 10);
  const vendorSlug = sanitizeFilenameToken(item.vendor);
  const catSlug = sanitizeFilenameToken(item.category);
  const amountStr = Number(item.amountTTC || 0).toFixed(2);
  const curCode = currencyCodeFromSymbol(item.currency);
  return `${safeDate}_${vendorSlug}_${catSlug}_${amountStr}${curCode}.pdf`;
}

function parseLocalizedNumber(raw: string): number {
  const cleaned = raw
    .replace(/[\s\u00a0]/g, '')
    .replace(/[€$£¥]/g, '')
    .replace(',', '.');
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
}

function normalizeDateToken(raw: string): string {
  const iso = raw.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const fr = raw.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (fr) {
    const yr = fr[3].length === 2 ? `20${fr[3]}` : fr[3];
    return `${yr}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function inferCategoryFromText(text: string): ExpenseCategory {
  const low = text.toLowerCase();
  if (
    /(restaurant|brasserie|bistro|café|cafe|repas|déjeuner|dejeuner|dîner|diner|uber eats|deliveroo|traiteur|boulangerie)/i.test(
      low
    )
  ) {
    return 'Repas';
  }
  if (
    /(sncf|tgv|train|uber|taxi|bolt|péage|peage|autoroute|carburant|totalenergies|shell|parking|indigo|air france|vol|avion|metro|navigo)/i.test(
      low
    )
  ) {
    return 'Transport';
  }
  if (/(hôtel|hotel|accor|ibis|novotel|airbnb|booking|nuitée|hébergement)/i.test(low)) {
    return 'Hébergement';
  }
  if (
    /(adobe|microsoft|aws|google cloud|github|figma|notion|slack|openai|saas|abonnement|licence|ovh|vercel)/i.test(
      low
    )
  ) {
    return 'Logiciel';
  }
  if (/(fnac|amazon|bureau|papeterie|fourniture|ldlc|apple|matériel|materiel)/i.test(low)) {
    return 'Fournitures';
  }
  if (/(avocat|comptable|conseil|audit|honoraires|notaire|prestation)/i.test(low)) {
    return 'Honoraires';
  }
  return 'Autre';
}

export function extractFieldsFromReceiptText(
  rawText: string,
  filename: string,
  defaultCurrency = '€',
  defaultEmployee = 'Camille Laurent'
): Omit<ExpenseReceiptItem, 'id' | 'createdAt' | 'status' | 'humanDecisionNote'> {
  const text = cleanNormalizedText(rawText || '');
  const combined = `${filename}\n${text}`;

  // Currency detection
  let currency = defaultCurrency;
  if (/(\bUSD\b|\$)/i.test(combined)) currency = '$';
  else if (/(\bGBP\b|£)/i.test(combined)) currency = '£';
  else if (/\bCHF\b/i.test(combined)) currency = 'CHF';
  else if (/(\bCNY\b|\bRMB\b|¥)/i.test(combined)) currency = '¥';
  else if (/(\bEUR\b|€)/i.test(combined)) currency = '€';

  // Date extraction
  const dateMatch = combined.match(
    /\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b/
  );
  const date = dateMatch ? normalizeDateToken(dateMatch[0]) : new Date().toISOString().slice(0, 10);
  const monthFolder = date.slice(0, 7);

  // Amounts: TTC, TVA, HT
  const ttcMatch =
    text.match(/(?:total\s*ttc|montant\s*ttc|net\s*[àa]\s*payer|total\s*[àa]\s*payer|ttc|total)\s*[:=]?\s*([0-9\s.,]+)/i) ||
    text.match(/([0-9]+[.,][0-9]{2})\s*(?:€|EUR|\$|USD|£|GBP|CHF)/i);
  const htMatch = text.match(/(?:total\s*ht|montant\s*ht|sous[-\s]?total|net\s*ht|ht)\s*[:=]?\s*([0-9\s.,]+)/i);
  const vatMatch = text.match(/(?:tva|vat|taxe)\s*(?:\d+(?:[.,]\d+)?\s*%)?\s*[:=]?\s*([0-9\s.,]+)/i);
  const vatRateMatch = text.match(/(?:tva|vat)\s*(\d+(?:[.,]\d+)?)\s*%/i);

  let amountTTC = ttcMatch ? parseLocalizedNumber(ttcMatch[1]) : 0;
  let amountHT = htMatch ? parseLocalizedNumber(htMatch[1]) : 0;
  let vatAmount = vatMatch ? parseLocalizedNumber(vatMatch[1]) : 0;
  let vatRate = vatRateMatch ? parseLocalizedNumber(vatRateMatch[1]) : 20;

  if (amountTTC === 0) {
    // Fallback: take largest plausible decimal number from text or filename
    const allNums = (combined.match(/\b\d{1,5}[.,]\d{2}\b/g) || [])
      .map(parseLocalizedNumber)
      .filter((n) => n > 0 && n < 100000);
    if (allNums.length > 0) {
      amountTTC = Math.max(...allNums);
    }
  }

  if (amountTTC > 0 && amountHT === 0 && vatAmount === 0) {
    const rate = vatRate >= 0 && vatRate <= 30 ? vatRate : 20;
    amountHT = Math.round((amountTTC / (1 + rate / 100)) * 100) / 100;
    vatAmount = Math.round((amountTTC - amountHT) * 100) / 100;
  } else if (amountTTC > 0 && amountHT > 0 && vatAmount === 0) {
    vatAmount = Math.max(0, Math.round((amountTTC - amountHT) * 100) / 100);
    vatRate = amountHT > 0 ? Math.round((vatAmount / amountHT) * 1000) / 10 : 0;
  } else if (amountTTC === 0 && amountHT > 0) {
    if (vatAmount === 0) {
      vatAmount = Math.round(amountHT * (vatRate / 100) * 100) / 100;
    }
    amountTTC = Math.round((amountHT + vatAmount) * 100) / 100;
  }

  // Vendor inference: first readable non-numeric text line, else filename stem
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 3 && /[A-Za-zÀ-ÿ]{3,}/.test(l));
  const rawStem = filename
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\d{4}[-_]\d{2}[-_]\d{2}\b/g, '')
    .trim();
  const vendor = (lines[0] || rawStem || 'Fournisseur').slice(0, 44);
  const category = inferCategoryFromText(`${vendor}\n${combined}`);

  const refMatch = combined.match(/\b(?:FAC|INV|REF|CB|TGV)[-_A-Z0-9]{3,20}\b/i);
  const ibanOrRef = refMatch ? refMatch[0].toUpperCase() : `DOC-${Date.now().toString().slice(-6)}`;

  const standardizedFileName = buildStandardizedExpenseName({
    date,
    vendor,
    category,
    amountTTC,
    currency,
  });

  return {
    originalFileName: filename,
    standardizedFileName,
    monthFolder,
    costCenter: category === 'Logiciel' ? 'Tech / R&D' : 'Commercial',
    date,
    vendor,
    category,
    amountHT,
    vatAmount,
    amountTTC,
    vatRate,
    currency,
    hasReceiptFile: true,
    extractedSource: 'pdf_local',
    rawExtractedSnippet: (text || filename).slice(0, 420),
    employeeName: defaultEmployee,
    ibanOrRef,
  };
}

export async function parseReceiptOrBankFileLocally(
  file: File,
  options: {
    defaultCurrency: string;
    defaultEmployee: string;
    onProgress?: (label: string) => void;
  }
): Promise<ExpenseReceiptItem[]> {
  const lowerName = file.name.toLowerCase();
  const isImage = /\.(png|jpe?g|webp|bmp)$/i.test(lowerName);
  const isTabular = /\.(csv|xlsx|xls)$/i.test(lowerName);

  if (isImage) {
    options.onProgress?.(`OCR Tesseract.js: ${file.name}`);
    let ocrText = '';
    try {
      const tesseractMod = await import('tesseract.js');
      const recognize =
        tesseractMod.recognize || tesseractMod.default?.recognize;
      if (typeof recognize === 'function') {
        const res = await recognize(file, 'fra+eng');
        ocrText = res?.data?.text || '';
      }
    } catch {
      // Offline / CDN fallback: fall back cleanly to filename heuristics without failing import
      ocrText = file.name;
    }
    const base = extractFieldsFromReceiptText(
      ocrText || file.name,
      file.name,
      options.defaultCurrency,
      options.defaultEmployee
    );
    return [
      {
        ...base,
        id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        extractedSource: 'tesseract_ocr',
        status: 'to_verify',
        humanDecisionNote: '',
        createdAt: new Date().toISOString(),
      },
    ];
  }

  if (isTabular) {
    options.onProgress?.(`CSV/Excel: ${file.name}`);
    let rows: string[][] = [];
    try {
      rows = await extractBalanceRows(file);
    } catch {
      const buf = await file.arrayBuffer();
      const raw = decodeBufferSafely(buf);
      rows = raw
        .split(/\r?\n/)
        .map((r) => r.split(/[;,\t]/).map((c) => c.trim()))
        .filter((r) => r.some(Boolean));
    }

    const items: ExpenseReceiptItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const joined = row.join(' ');
      if (i === 0 && /(date|libell[ée]|montant|amount|vendor|fournisseur)/i.test(joined)) {
        continue;
      }
      const numCell = row.find((cell) => /^-?\d+(?:[.,]\d{1,2})?$/.test(cell.replace(/[\s€$£]/g, '')));
      if (!numCell) continue;
      const parsedAmount = Math.abs(parseLocalizedNumber(numCell));
      if (parsedAmount <= 0) continue;

      const dateCell = row.find((c) => /\d{2,4}[-/.]\d{1,2}[-/.]\d{2,4}/.test(c));
      const textCells = row.filter(
        (c) =>
          c !== dateCell &&
          c !== numCell &&
          /[A-Za-zÀ-ÿ]{3,}/.test(c)
      );
      const vendor = (textCells[0] || file.name).slice(0, 44);
      const category = inferCategoryFromText(joined);
      const date = dateCell
        ? normalizeDateToken(dateCell)
        : new Date().toISOString().slice(0, 10);
      const amountHT = Math.round((parsedAmount / 1.2) * 100) / 100;
      const vatAmount = Math.round((parsedAmount - amountHT) * 100) / 100;

      items.push({
        id: `exp_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
        originalFileName: file.name,
        standardizedFileName: buildStandardizedExpenseName({
          date,
          vendor,
          category,
          amountTTC: parsedAmount,
          currency: options.defaultCurrency,
        }),
        monthFolder: date.slice(0, 7),
        costCenter: category === 'Logiciel' ? 'Tech / R&D' : 'Commercial',
        date,
        vendor,
        category,
        amountHT,
        vatAmount,
        amountTTC: parsedAmount,
        vatRate: 20,
        currency: options.defaultCurrency,
        hasReceiptFile: false,
        extractedSource: 'csv_bank',
        rawExtractedSnippet: joined.slice(0, 320),
        status: 'to_verify',
        humanDecisionNote: '',
        employeeName: options.defaultEmployee,
        ibanOrRef: `BANK-${String(i + 1).padStart(3, '0')}`,
        createdAt: new Date().toISOString(),
      });
    }

    if (items.length > 0) return items;
  }

  // PDF or TXT local extraction
  options.onProgress?.(`Local parser: ${file.name}`);
  let text = '';
  try {
    text = await extractTextFromAnyFile(file);
  } catch {
    text = file.name;
  }

  const base = extractFieldsFromReceiptText(
    text || file.name,
    file.name,
    options.defaultCurrency,
    options.defaultEmployee
  );
  return [
    {
      ...base,
      id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      extractedSource: 'pdf_local',
      status: 'to_verify',
      humanDecisionNote: '',
      createdAt: new Date().toISOString(),
    },
  ];
}

export function findMatchingPrecedent(
  item: ExpenseReceiptItem,
  precedents: ExpensePrecedent[]
): ExpensePrecedent | null {
  const vendorLow = item.vendor.toLowerCase();
  for (const p of precedents) {
    const pat = p.vendorPattern.toLowerCase().trim();
    const vendorMatches =
      pat.length >= 2 && (vendorLow.includes(pat) || pat.includes(vendorLow));
    const catMatches = p.category === item.category;
    if ((vendorMatches || catMatches) && item.amountTTC <= p.maxExceptionTTC) {
      return p;
    }
  }
  return null;
}

export function evaluateExpenseCompliance(
  item: ExpenseReceiptItem,
  allItems: ExpenseReceiptItem[],
  rules: ExpenseRule[],
  precedents: ExpensePrecedent[],
  lang: LangCode
): ExpenseEvaluationResult {
  const reasons: string[] = [];

  // 1. Potential duplicate detection
  const duplicate = allItems.find(
    (other) =>
      other.id !== item.id &&
      other.date === item.date &&
      Math.abs(other.amountTTC - item.amountTTC) <= 0.05 &&
      other.vendor.trim().toLowerCase() === item.vendor.trim().toLowerCase()
  );

  // 2. Match applicable rule (specific category first, then 'all')
  const specificRule = rules.find((r) => r.category === item.category);
  const globalRule = rules.find((r) => r.category === 'all');
  const effectiveRule = specificRule || globalRule;
  const vatRecoverable = specificRule ? specificRule.vatRecoverable : true;

  if (effectiveRule) {
    if (item.amountTTC > effectiveRule.maxAmountTTC) {
      const diff = (item.amountTTC - effectiveRule.maxAmountTTC).toFixed(2);
      reasons.push(
        lang === 'en'
          ? `Exceeds "${effectiveRule.label}" (${effectiveRule.maxAmountTTC}${item.currency}) by ${diff}${item.currency}`
          : lang === 'zh'
            ? `超出“${effectiveRule.label}”上限 (${effectiveRule.maxAmountTTC}${item.currency}) ${diff}${item.currency}`
            : `Dépassement de "${effectiveRule.label}" (${effectiveRule.maxAmountTTC}${item.currency}) de +${diff}${item.currency}`
      );
    }
    const receiptThresh = globalRule?.requireReceiptAbove ?? effectiveRule.requireReceiptAbove;
    if (!item.hasReceiptFile && item.amountTTC >= receiptThresh) {
      reasons.push(
        lang === 'en'
          ? `Missing receipt above ${receiptThresh}${item.currency}`
          : lang === 'zh'
            ? `金额超过 ${receiptThresh}${item.currency} 且缺少清晰凭证`
            : `Justificatif manquant ou illisible au-dessus de ${receiptThresh}${item.currency}`
      );
    }
    if (!vatRecoverable && item.vatAmount > 0) {
      reasons.push(
        lang === 'en'
          ? `Non-recoverable VAT on ${item.category} (${item.vatAmount.toFixed(2)}${item.currency})`
          : lang === 'zh'
            ? `${item.category} 类别增值税不可抵扣 (${item.vatAmount.toFixed(2)}${item.currency})`
            : `TVA non récupérable sur ${item.category} (${item.vatAmount.toFixed(2)}${item.currency})`
      );
    }
  }

  const matchedPrecedent = findMatchingPrecedent(item, precedents);

  if (duplicate) {
    reasons.unshift(
      lang === 'en'
        ? `Potential duplicate with ${duplicate.standardizedFileName}`
        : lang === 'zh'
          ? `疑似与 ${duplicate.standardizedFileName} 重复入账`
          : `Doublon potentiel détecté (${duplicate.date} · ${duplicate.amountTTC.toFixed(2)}${duplicate.currency})`
    );
    return {
      compliance: 'duplicate',
      reasons,
      vatRecoverable,
      matchedPrecedent,
      duplicateOfId: duplicate.id,
    };
  }

  if (reasons.length > 0) {
    return {
      compliance: 'exception_needed',
      reasons,
      vatRecoverable,
      matchedPrecedent,
      duplicateOfId: null,
    };
  }

  return {
    compliance: 'compliant',
    reasons: [],
    vatRecoverable,
    matchedPrecedent,
    duplicateOfId: null,
  };
}

export function isCloudAiBlockedByAirGap(privacyMode: ComptaPrivacyMode): boolean {
  if (privacyMode !== 'local_airgap') return false;
  const cfg = loadAiConfig();
  const badge = getActiveAiBadgeLabel('fr');
  if (cfg.provider === 'ollama' || cfg.provider === 'lmstudio' || cfg.provider === 'webllm') {
    return false;
  }
  return badge.tier === 'cloud';
}

export function anonymizeExpenseForCloudAi(
  item: ExpenseReceiptItem,
  companyName: string,
  evaluation: ExpenseEvaluationResult
): {
  maskedPayload: string;
  tokenMap: PiiTokenReplacement[];
} {
  const tokenMap: PiiTokenReplacement[] = [];

  const register = (original: string | undefined, token: string) => {
    const clean = (original || '').trim();
    if (clean.length >= 2) {
      tokenMap.push({ token, original: clean });
    }
  };

  register(item.employeeName, '[EMPLOYÉ_A]');
  register(companyName, '[ENTREPRISE_1]');
  register(item.vendor, '[FOURNISSEUR_X]');
  register(item.ibanOrRef, '[RÉF_MASQUÉE]');

  const scrubText = (input: string): string => {
    let out = input || '';
    // Sort longest first to avoid partial replacement
    const sorted = [...tokenMap].sort(
      (a, b) => b.original.length - a.original.length
    );
    for (const pair of sorted) {
      const escaped = pair.original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escaped, 'gi'), pair.token);
    }
    // Generic PII regexes (IBAN, email, phone, street address, SIRET/invoice refs)
    out = out.replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g, '[IBAN_MASQUÉ]');
    out = out.replace(
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
      '[EMAIL_MASQUÉ]'
    );
    out = out.replace(
      /\b(?:\+?\d{1,3}[\s.-]?)?(?:\(0\)|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/g,
      '[TÉL_MASQUÉ]'
    );
    out = out.replace(
      /\b\d{1,4}\s+(?:rue|avenue|av\.|boulevard|bd|place|chemin|allée|impasse|street|road)\b[^\n,;]*/gi,
      '[ADRESSE_MASQUÉE]'
    );
    out = out.replace(/\b(?:FAC|INV|SIRET|SIREN)[-_:\s]*[A-Z0-9-]{4,18}\b/gi, '[RÉF_MASQUÉE]');
    // Replace exact amounts in free text with bracketed tokens
    out = out.replace(/\b\d{1,6}[.,]\d{2}\s*(?:€|EUR|\$|USD|£|GBP|CHF|¥)?/g, '[MONTANT_MASQUÉ]');
    return out;
  };

  const maskedPayload = [
    `Date: ${item.date} | Catégorie: ${item.category} | Centre de coûts: ${item.costCenter}`,
    `Employé: [EMPLOYÉ_A] | Entreprise: [ENTREPRISE_1] | Tiers: [FOURNISSEUR_X]`,
    `Montant HT: [MONTANT_HT] | TVA (${item.vatRate}%): [MONTANT_TVA] | TTC: [MONTANT_TTC] (${item.currency})`,
    `Justificatif joint: ${item.hasReceiptFile ? 'Oui' : 'Non'} | TVA récupérable règle: ${evaluation.vatRecoverable ? 'Oui' : 'Non'}`,
    `Statut règles locales: ${evaluation.compliance} — ${scrubText(evaluation.reasons.join(' ; ') || 'Aucun écart')}`,
    `Extrait anonymisé: ${scrubText(item.rawExtractedSnippet)}`,
    item.humanDecisionNote
      ? `Note comptable anonymisée: ${scrubText(item.humanDecisionNote)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { maskedPayload, tokenMap };
}

export function restoreAnonymizedResponse(
  aiText: string,
  tokenMap: PiiTokenReplacement[]
): string {
  let out = aiText;
  for (const pair of tokenMap) {
    const escaped = pair.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escaped, 'g'), pair.original);
  }
  return out;
}

export function exportExpensesToCsv(
  items: ExpenseReceiptItem[],
  rules: ExpenseRule[],
  precedents: ExpensePrecedent[],
  lang: LangCode
): void {
  const header = [
    'Mois',
    'Date',
    'Statut',
    'Fichier_Standardise',
    'Fournisseur',
    'Categorie',
    'Centre_Couts',
    'Montant_HT',
    'TVA',
    'Montant_TTC',
    'Devise',
    'TVA_Recuperable',
    'Justificatif',
    'Conformite_Regles',
    'Note_Decision_Humaine',
    'Jurisprudence_Precedent',
  ];

  const rows = items.map((item) => {
    const ev = evaluateExpenseCompliance(item, items, rules, precedents, lang);
    return [
      item.monthFolder,
      item.date,
      item.status,
      item.standardizedFileName,
      item.vendor.replace(/;/g, ','),
      item.category,
      item.costCenter,
      item.amountHT.toFixed(2),
      item.vatAmount.toFixed(2),
      item.amountTTC.toFixed(2),
      currencyCodeFromSymbol(item.currency),
      ev.vatRecoverable ? 'OUI' : 'NON',
      item.hasReceiptFile ? 'OUI' : 'MANQUANT',
      ev.compliance,
      (item.humanDecisionNote || '').replace(/[;\n\r]+/g, ' '),
      ev.matchedPrecedent ? ev.matchedPrecedent.rationale.replace(/[;\n\r]+/g, ' ') : '',
    ];
  });

  const csvContent =
    '\uFEFF' + [header, ...rows].map((r) => r.join(';')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bordereau_notes_frais_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
