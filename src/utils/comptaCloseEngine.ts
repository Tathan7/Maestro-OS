import type { LangCode } from '../types/maestro';
import {
  decodeBufferSafely,
  extractBalanceRows,
  extractTextFromAnyFile,
  repairMojibake,
} from './fileExtractor';
import type { PiiTokenReplacement } from './comptaExpensesEngine';

export type CloseEntrySource = 'ledger' | 'bank' | 'invoice';
export type CloseEntryStatus = 'matched' | 'unmatched' | 'exception_approved';

export interface AccountingEntry {
  id: string;
  source: CloseEntrySource;
  journalCode: string;
  entryDate: string; // YYYY-MM-DD
  accountNum: string;
  accountLabel: string;
  pieceRef: string;
  label: string;
  party: string;
  debit: number;
  credit: number;
  amount: number; // positive magnitude
  vatRate?: number;
  lettrageCode?: string;
  matchScore?: number;
  matchedWithId?: string;
  status: CloseEntryStatus;
  humanNote?: string;
  fileName?: string;
  createdAt: string;
}

export interface CloseAnomalyItem {
  id: string;
  kind: 'duplicate' | 'vat_cutoff' | 'suspense_account' | 'benford_deviation';
  severity: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  entryIds: string[];
  resolved?: boolean;
  resolutionNote?: string;
}

export interface BenfordDigitStat {
  digit: number;
  observedCount: number;
  observedPct: number;
  expectedPct: number;
  diffPct: number;
}

export interface BenfordAnalysisResult {
  sampleSize: number;
  mad: number;
  riskLevel: 'normal' | 'watch' | 'anomaly';
  digits: BenfordDigitStat[];
}

export interface AuditTrailEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

const CLOSE_STORAGE_KEYS = {
  entries: 'maestro_compta_close_entries_v1',
  audit: 'maestro_compta_audit_trail_v1',
};

const BENFORD_EXPECTED: Record<number, number> = {
  1: 30.103,
  2: 17.609,
  3: 12.494,
  4: 9.691,
  5: 7.918,
  6: 6.695,
  7: 5.799,
  8: 5.115,
  9: 4.576,
};

export const SAMPLE_CLOSE_ENTRIES: AccountingEntry[] = [
  {
    id: 'cl_1',
    source: 'invoice',
    journalCode: 'AC',
    entryDate: '2026-11-04',
    accountNum: '401000',
    accountLabel: 'Fournisseurs',
    pieceRef: 'FAC-2026-412',
    label: 'Facture Cabinet Conseil Strategy',
    party: 'Cabinet Horizon Advisory',
    debit: 0,
    credit: 2400.0,
    amount: 2400.0,
    vatRate: 20,
    status: 'unmatched',
    createdAt: '2026-11-04T09:15:00.000Z',
  },
  {
    id: 'cl_2',
    source: 'bank',
    journalCode: 'BQ',
    entryDate: '2026-11-06',
    accountNum: '512000',
    accountLabel: 'Banque Principale',
    pieceRef: 'VIR-88291',
    label: 'VIR SEPA CABINET HORIZON ADVISORY FAC 412',
    party: 'Cabinet Horizon Advisory',
    debit: 0,
    credit: 2400.0,
    amount: 2400.0,
    status: 'unmatched',
    createdAt: '2026-11-06T11:20:00.000Z',
  },
  {
    id: 'cl_3',
    source: 'invoice',
    journalCode: 'VE',
    entryDate: '2026-11-10',
    accountNum: '411000',
    accountLabel: 'Clients',
    pieceRef: 'V-2026-109',
    label: 'Prestation Audit Q4 Client Alpha',
    party: 'Groupe Alpha SAS',
    debit: 4850.0,
    credit: 0,
    amount: 4850.0,
    vatRate: 20,
    status: 'unmatched',
    createdAt: '2026-11-10T14:00:00.000Z',
  },
  {
    id: 'cl_4',
    source: 'bank',
    journalCode: 'BQ',
    entryDate: '2026-11-12',
    accountNum: '512000',
    accountLabel: 'Banque Principale',
    pieceRef: 'VIR-90112',
    label: 'REMISE VIREMENT GROUPE ALPHA SAS V-2026-109',
    party: 'Groupe Alpha SAS',
    debit: 4850.0,
    credit: 0,
    amount: 4850.0,
    status: 'unmatched',
    createdAt: '2026-11-12T10:05:00.000Z',
  },
  {
    id: 'cl_5',
    source: 'invoice',
    journalCode: 'AC',
    entryDate: '2026-11-14',
    accountNum: '606400',
    accountLabel: 'Fournitures administratives',
    pieceRef: 'FAC-7741',
    label: 'Licence Cloud & Infrastructure',
    party: 'CloudScale Europe',
    debit: 890.0,
    credit: 0,
    amount: 890.0,
    vatRate: 20,
    status: 'unmatched',
    createdAt: '2026-11-14T16:10:00.000Z',
  },
  {
    id: 'cl_6',
    source: 'invoice',
    journalCode: 'AC',
    entryDate: '2026-11-16',
    accountNum: '606400',
    accountLabel: 'Fournitures administratives',
    pieceRef: 'FAC-7741-BIS',
    label: 'Licence Cloud & Infrastructure (saisie doublon)',
    party: 'CloudScale Europe',
    debit: 890.0,
    credit: 0,
    amount: 890.0,
    vatRate: 20,
    status: 'unmatched',
    createdAt: '2026-11-16T08:40:00.000Z',
  },
  {
    id: 'cl_7',
    source: 'bank',
    journalCode: 'BQ',
    entryDate: '2026-11-18',
    accountNum: '512000',
    accountLabel: 'Banque Principale',
    pieceRef: 'CB-4410',
    label: 'Frais bancaires mensuels & commission carte',
    party: 'Banque Centrale Pro',
    debit: 0,
    credit: 42.5,
    amount: 42.5,
    status: 'unmatched',
    createdAt: '2026-11-18T18:00:00.000Z',
  },
  {
    id: 'cl_8',
    source: 'ledger',
    journalCode: 'OD',
    entryDate: '2026-11-20',
    accountNum: '471000',
    accountLabel: "Compte d'attente à régulariser",
    pieceRef: 'OD-1120',
    label: 'Virement reçu non affecté client inconnu',
    party: 'Tiers à identifier',
    debit: 0,
    credit: 1350.0,
    amount: 1350.0,
    status: 'unmatched',
    createdAt: '2026-11-20T09:00:00.000Z',
  },
  {
    id: 'cl_9',
    source: 'ledger',
    journalCode: 'AC',
    entryDate: '2025-12-29',
    accountNum: '622600',
    accountLabel: 'Honoraires',
    pieceRef: 'FAC-2025-999',
    label: 'Honoraires exercice N-1 hors cut-off',
    party: 'Audit Legal Partner',
    debit: 1950.0,
    credit: 0,
    amount: 1950.0,
    vatRate: 13.5,
    status: 'unmatched',
    createdAt: '2026-11-21T12:00:00.000Z',
  },
  {
    id: 'cl_10',
    source: 'ledger',
    journalCode: 'VE',
    entryDate: '2026-11-24',
    accountNum: '706000',
    accountLabel: 'Prestations de services',
    pieceRef: 'V-2026-114',
    label: 'Mission Structuration Financière',
    party: 'BioTech Nord',
    debit: 0,
    credit: 3120.0,
    amount: 3120.0,
    vatRate: 20,
    status: 'unmatched',
    createdAt: '2026-11-24T15:30:00.000Z',
  },
  {
    id: 'cl_11',
    source: 'bank',
    journalCode: 'BQ',
    entryDate: '2026-11-25',
    accountNum: '512000',
    accountLabel: 'Banque Principale',
    pieceRef: 'VIR-92014',
    label: 'VIREMENT RECU BIOTECH NORD 114',
    party: 'BioTech Nord',
    debit: 3120.0,
    credit: 0,
    amount: 3120.0,
    status: 'unmatched',
    createdAt: '2026-11-25T10:15:00.000Z',
  },
  {
    id: 'cl_12',
    source: 'ledger',
    journalCode: 'AC',
    entryDate: '2026-11-28',
    accountNum: '625100',
    accountLabel: 'Voyages et déplacements',
    pieceRef: 'NDF-2026-88',
    label: 'Billets TGV + Hôtel Lyon séminaire',
    party: 'SNCF / Accor',
    debit: 540.0,
    credit: 0,
    amount: 540.0,
    vatRate: 10,
    status: 'unmatched',
    createdAt: '2026-11-28T17:45:00.000Z',
  },
];

export function loadCloseEntries(): AccountingEntry[] {
  try {
    const raw = localStorage.getItem(CLOSE_STORAGE_KEYS.entries);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AccountingEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCloseEntries(entries: AccountingEntry[]): void {
  try {
    localStorage.setItem(CLOSE_STORAGE_KEYS.entries, JSON.stringify(entries));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadAuditTrail(): AuditTrailEvent[] {
  try {
    const raw = localStorage.getItem(CLOSE_STORAGE_KEYS.audit);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AuditTrailEvent[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearAuditTrail(): void {
  try {
    localStorage.setItem(CLOSE_STORAGE_KEYS.audit, JSON.stringify([]));
  } catch {
    // Ignore storage quota issues
  }
}

export function appendAuditTrailEvent(
  event: Omit<AuditTrailEvent, 'id' | 'timestamp'>
): AuditTrailEvent[] {
  const existing = loadAuditTrail();
  const next: AuditTrailEvent[] = [
    {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...event,
    },
    ...existing,
  ].slice(0, 120);
  try {
    localStorage.setItem(CLOSE_STORAGE_KEYS.audit, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

function normalizeDateIso(raw: string): string {
  const clean = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  // FEC format YYYYMMDD
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = clean.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return new Date().toISOString().slice(0, 10);
}

function parseLocalizedNumber(raw: string | number | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const normalized = String(raw)
    .replace(/[\s\u00a0€$£¥]/g, '')
    .replace(/,(?=\d{1,2}$)/, '.')
    .replace(/,/g, '');
  const n = parseFloat(normalized);
  return Number.isFinite(n) ? n : 0;
}

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

export async function parseAccountingDocumentLocally(
  file: File
): Promise<AccountingEntry[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const nowIso = new Date().toISOString();
  const stamp = Date.now().toString(36).slice(-4);

  // 1. JSON structured accounting entries
  if (ext === 'json') {
    const raw = repairMojibake(decodeBufferSafely(await file.arrayBuffer()));
    const parsed = JSON.parse(raw) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { entries?: unknown[] })?.entries)
        ? (parsed as { entries: unknown[] }).entries
        : [];
    return arr
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((row, idx) => {
        const debit = Math.abs(parseLocalizedNumber(row.debit as string | number));
        const credit = Math.abs(parseLocalizedNumber(row.credit as string | number));
        const rawAmt = parseLocalizedNumber(row.amount as string | number);
        const amount = Math.max(debit, credit, Math.abs(rawAmt));
        const acc = String(row.accountNum || row.account || '471000');
        const inferredSource: CloseEntrySource =
          row.source === 'bank' || row.source === 'invoice' || row.source === 'ledger'
            ? row.source
            : acc.startsWith('512') || String(row.journalCode || '').toUpperCase() === 'BQ'
              ? 'bank'
              : acc.startsWith('401') || acc.startsWith('411')
                ? 'invoice'
                : 'ledger';
        return {
          id: `imp_${stamp}_${idx}`,
          source: inferredSource,
          journalCode: String(row.journalCode || row.journal || (inferredSource === 'bank' ? 'BQ' : 'OD')).toUpperCase(),
          entryDate: normalizeDateIso(String(row.entryDate || row.date || '')),
          accountNum: acc,
          accountLabel: String(row.accountLabel || acc),
          pieceRef: String(row.pieceRef || row.ref || `IMP-${idx + 1}`),
          label: String(row.label || row.description || file.name),
          party: String(row.party || row.vendor || row.client || 'Tiers importé'),
          debit: debit || (rawAmt > 0 ? rawAmt : 0),
          credit: credit || (rawAmt < 0 ? Math.abs(rawAmt) : 0),
          amount,
          status: 'unmatched' as const,
          fileName: file.name,
          createdAt: nowIso,
        };
      })
      .filter((e) => e.amount > 0);
  }

  // 2. FEC / CSV / XLSX / TXT tabular rows
  if (['csv', 'txt', 'fec', 'tsv', 'xlsx', 'xls'].includes(ext)) {
    const rows = await extractBalanceRows(file);
    if (rows.length === 0) return [];

    // Detect FEC header or standard columns
    const header = rows[0].map((c) => c.toLowerCase().trim());
    const isFec =
      header.some((h) => h.includes('journalcode')) ||
      header.some((h) => h.includes('comptenum')) ||
      header.some((h) => h.includes('ecrituredate'));

    const entries: AccountingEntry[] = [];
    const startIdx =
      header.some((h) => /date|journal|compte|montant|debit|amount|libell/i.test(h))
        ? 1
        : 0;

    for (let i = startIdx; i < rows.length; i++) {
      const cols = rows[i].map((c) => c.trim());
      if (cols.length < 2) continue;

      if (isFec && cols.length >= 12) {
        const journalCode = cols[0] || 'OD';
        const entryDate = normalizeDateIso(cols[3] || cols[9] || '');
        const accountNum = cols[4] || '471000';
        const accountLabel = cols[5] || accountNum;
        const party = cols[7] || cols[5] || 'Tiers FEC';
        const pieceRef = cols[8] || `FEC-${i}`;
        const label = cols[10] || accountLabel;
        const debit = Math.abs(parseLocalizedNumber(cols[11]));
        const credit = Math.abs(parseLocalizedNumber(cols[12]));
        const amount = Math.max(debit, credit);
        if (amount <= 0) continue;
        const source: CloseEntrySource =
          accountNum.startsWith('512') || journalCode.toUpperCase() === 'BQ'
            ? 'bank'
            : accountNum.startsWith('401') || accountNum.startsWith('411')
              ? 'invoice'
              : 'ledger';
        entries.push({
          id: `fec_${stamp}_${i}`,
          source,
          journalCode: journalCode.toUpperCase(),
          entryDate,
          accountNum,
          accountLabel,
          pieceRef,
          label,
          party,
          debit,
          credit,
          amount,
          status: 'unmatched',
          fileName: file.name,
          createdAt: nowIso,
        });
        continue;
      }

      // Generic CSV / Bank statement / Ledger export
      const dateCol =
        cols.find((c) => /^\d{4}-\d{2}-\d{2}$|^\d{2}[/-]\d{2}[/-]\d{4}$|^\d{8}$/.test(c)) || '';
      const accCol = cols.find((c) => /^[1-8]\d{2,7}$/.test(c)) || '';
      const numericCols = cols
        .map((c) => ({ raw: c, val: parseLocalizedNumber(c) }))
        .filter(
          (x) =>
            x.val !== 0 &&
            !/^\d{4}-\d{2}-\d{2}$|^\d{8}$|^[1-8]\d{3,7}$/.test(x.raw)
        );
      if (numericCols.length === 0) continue;

      const debit =
        numericCols.length >= 2 ? Math.abs(numericCols[0].val) : numericCols[0].val > 0 ? numericCols[0].val : 0;
      const credit =
        numericCols.length >= 2
          ? Math.abs(numericCols[1].val)
          : numericCols[0].val < 0
            ? Math.abs(numericCols[0].val)
            : 0;
      const amount = Math.max(debit, credit, Math.abs(numericCols[numericCols.length - 1].val));
      if (amount <= 0) continue;

      const textCols = cols.filter(
        (c) =>
          c.length >= 3 &&
          c !== dateCol &&
          c !== accCol &&
          parseLocalizedNumber(c) === 0
      );
      const label = textCols.join(' · ').slice(0, 110) || file.name;
      const party = textCols[0] || file.name.replace(/\.[^/.]+$/, '');
      const inferredBank =
        file.name.toLowerCase().includes('banq') ||
        file.name.toLowerCase().includes('bank') ||
        file.name.toLowerCase().includes('relev') ||
        accCol.startsWith('512');

      entries.push({
        id: `csv_${stamp}_${i}`,
        source: inferredBank ? 'bank' : accCol ? 'ledger' : 'invoice',
        journalCode: inferredBank ? 'BQ' : accCol ? 'OD' : 'AC',
        entryDate: normalizeDateIso(dateCol),
        accountNum: accCol || (inferredBank ? '512000' : '401000'),
        accountLabel: inferredBank ? 'Banque' : 'Compte importé',
        pieceRef: `IMP-${i}`,
        label,
        party,
        debit,
        credit,
        amount,
        status: 'unmatched',
        fileName: file.name,
        createdAt: nowIso,
      });
    }
    return entries;
  }

  // 3. PDF / Documents (local extraction via PDF.js)
  const text = await extractTextFromAnyFile(file);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 6);
  const extracted: AccountingEntry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const amtMatch = line.match(/(\d{1,6}(?:[\s\u00a0]\d{3})*[.,]\d{2})\s*(?:€|EUR|\$|USD)?/);
    if (!amtMatch) continue;
    const amount = parseLocalizedNumber(amtMatch[1]);
    if (amount <= 0) continue;
    const dateMatch = line.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})\b/);
    const isBank =
      /virement|sepa|carte|cb\b|prélèvement|banque|relevé/i.test(line) ||
      /relev|bank|banq/i.test(file.name);
    extracted.push({
      id: `pdf_${stamp}_${i}`,
      source: isBank ? 'bank' : 'invoice',
      journalCode: isBank ? 'BQ' : 'AC',
      entryDate: normalizeDateIso(dateMatch?.[1] || ''),
      accountNum: isBank ? '512000' : '401000',
      accountLabel: isBank ? 'Banque Principale' : 'Facture PDF',
      pieceRef: file.name.slice(0, 18),
      label: line.slice(0, 100),
      party: line.replace(/\d+/g, '').trim().slice(0, 40) || file.name,
      debit: isBank ? 0 : amount,
      credit: isBank ? amount : 0,
      amount,
      status: 'unmatched',
      fileName: file.name,
      createdAt: nowIso,
    });
  }
  return extracted.slice(0, 60);
}

export function runAutoLettrage(rawEntries: AccountingEntry[]): AccountingEntry[] {
  const entries = rawEntries.map((e) => ({ ...e }));
  const bankItems = entries.filter(
    (e) => e.source === 'bank' && e.status !== 'exception_approved'
  );
  const docItems = entries.filter(
    (e) => e.source !== 'bank' && e.status !== 'exception_approved'
  );

  // Clear previous automatic matches while preserving manual exception approvals
  for (const e of entries) {
    if (e.status !== 'exception_approved') {
      e.status = 'unmatched';
      e.lettrageCode = undefined;
      e.matchScore = undefined;
      e.matchedWithId = undefined;
    }
  }

  const usedBankIds = new Set<string>();
  const usedDocIds = new Set<string>();
  let letterIdx = 1;

  for (const doc of docItems) {
    if (usedDocIds.has(doc.id)) continue;
    let bestBank: AccountingEntry | null = null;
    let bestScore = 0;

    const docTokens = new Set([
      ...tokenize(doc.party),
      ...tokenize(doc.label),
      ...tokenize(doc.pieceRef),
    ]);

    for (const bk of bankItems) {
      if (usedBankIds.has(bk.id)) continue;
      const diffAmt = Math.abs(doc.amount - bk.amount);
      if (diffAmt > Math.max(2, doc.amount * 0.02)) continue;

      let score = 0;
      if (diffAmt <= 0.02) score += 55;
      else if (diffAmt <= 1.0) score += 40;
      else score += 20;

      const dDoc = new Date(doc.entryDate).getTime();
      const dBk = new Date(bk.entryDate).getTime();
      const dayDiff =
        Number.isFinite(dDoc) && Number.isFinite(dBk)
          ? Math.abs(dDoc - dBk) / 86400000
          : 99;
      if (dayDiff <= 3) score += 25;
      else if (dayDiff <= 10) score += 16;
      else if (dayDiff <= 30) score += 8;

      const bkTokens = new Set([
        ...tokenize(bk.party),
        ...tokenize(bk.label),
        ...tokenize(bk.pieceRef),
      ]);
      let overlap = 0;
      for (const tok of docTokens) {
        if (bkTokens.has(tok)) overlap += 1;
      }
      score += Math.min(20, overlap * 10);

      if (score >= 70 && score > bestScore) {
        bestScore = score;
        bestBank = bk;
      }
    }

    if (bestBank) {
      const code = `A${String(letterIdx++).padStart(2, '0')}`;
      usedBankIds.add(bestBank.id);
      usedDocIds.add(doc.id);

      doc.status = 'matched';
      doc.lettrageCode = code;
      doc.matchScore = Math.min(100, bestScore);
      doc.matchedWithId = bestBank.id;

      bestBank.status = 'matched';
      bestBank.lettrageCode = code;
      bestBank.matchScore = Math.min(100, bestScore);
      bestBank.matchedWithId = doc.id;
    }
  }

  return entries;
}

export function computeBenfordAnalysis(
  entries: AccountingEntry[]
): BenfordAnalysisResult {
  const counts: Record<number, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
    7: 0,
    8: 0,
    9: 0,
  };
  let sampleSize = 0;

  for (const e of entries) {
    const val = Math.abs(e.amount);
    if (!Number.isFinite(val) || val < 1) continue;
    const str = val.toFixed(2).replace(/^0+/, '').replace(/\./g, '');
    const firstDigit = Number(str[0]);
    if (firstDigit >= 1 && firstDigit <= 9) {
      counts[firstDigit] += 1;
      sampleSize += 1;
    }
  }

  let madSum = 0;
  const digits: BenfordDigitStat[] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
    const observedCount = counts[d];
    const observedPct =
      sampleSize > 0 ? Math.round((observedCount / sampleSize) * 1000) / 10 : 0;
    const expectedPct = BENFORD_EXPECTED[d];
    const diffPct = Math.round((observedPct - expectedPct) * 10) / 10;
    madSum += Math.abs(observedPct / 100 - expectedPct / 100);
    return { digit: d, observedCount, observedPct, expectedPct, diffPct };
  });

  const mad = sampleSize > 0 ? Math.round((madSum / 9) * 10000) / 10000 : 0;
  const riskLevel: BenfordAnalysisResult['riskLevel'] =
    sampleSize < 8 || mad <= 0.04
      ? 'normal'
      : mad <= 0.08
        ? 'watch'
        : 'anomaly';

  return { sampleSize, mad, riskLevel, digits };
}

export function detectCloseAnomalies(
  entries: AccountingEntry[],
  fiscalYear: string,
  lang: LangCode
): CloseAnomalyItem[] {
  const anomalies: CloseAnomalyItem[] = [];
  const targetYearMatch = (fiscalYear || '').match(/\d{4}/);
  const targetYear = targetYearMatch?.[0] || '2026';

  // 1. Exact or near duplicates within the same source
  const seenPairs = new Set<string>();
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.source !== b.source) continue;
      if (Math.abs(a.amount - b.amount) > 0.05) continue;
      const partyMatch =
        a.party.trim().toLowerCase() === b.party.trim().toLowerCase() ||
        tokenize(a.label).some((t) => tokenize(b.label).includes(t));
      if (!partyMatch) continue;
      const dA = new Date(a.entryDate).getTime();
      const dB = new Date(b.entryDate).getTime();
      const days =
        Number.isFinite(dA) && Number.isFinite(dB)
          ? Math.abs(dA - dB) / 86400000
          : 0;
      if (days <= 7) {
        const key = [a.id, b.id].sort().join('_');
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        anomalies.push({
          id: `dup_${key}`,
          kind: 'duplicate',
          severity: 'high',
          entryIds: [a.id, b.id],
          title:
            lang === 'en'
              ? `Potential duplicate: ${a.party} (${a.amount.toFixed(2)})`
              : lang === 'zh'
                ? `疑似重复入账：${a.party} (${a.amount.toFixed(2)})`
                : `Doublon potentiel : ${a.party} (${a.amount.toFixed(2)})`,
          detail: `${a.pieceRef} (${a.entryDate}) vs ${b.pieceRef} (${b.entryDate})`,
        });
      }
    }
  }

  // 2. Cut-off & abnormal VAT checks
  for (const e of entries) {
    if (e.entryDate && !e.entryDate.startsWith(targetYear)) {
      anomalies.push({
        id: `cut_${e.id}`,
        kind: 'vat_cutoff',
        severity: 'high',
        entryIds: [e.id],
        title:
          lang === 'en'
            ? `Cut-off / period mismatch (${e.entryDate})`
            : lang === 'zh'
              ? `跨期 / 截止期异常 (${e.entryDate})`
              : `Écriture hors exercice / Cut-off (${e.entryDate})`,
        detail: `${e.pieceRef} · ${e.label}`,
      });
    }
    if (
      typeof e.vatRate === 'number' &&
      ![0, 2.1, 5.5, 10, 20].includes(e.vatRate)
    ) {
      anomalies.push({
        id: `vat_${e.id}`,
        kind: 'vat_cutoff',
        severity: 'medium',
        entryIds: [e.id],
        title:
          lang === 'en'
            ? `Unusual VAT rate (${e.vatRate}%)`
            : lang === 'zh'
              ? `异常增值税率 (${e.vatRate}%)`
              : `Taux de TVA inhabituel (${e.vatRate} %)`,
        detail: `${e.pieceRef} · ${e.party}`,
      });
    }
    if (e.accountNum.startsWith('471') || e.accountNum.startsWith('47')) {
      anomalies.push({
        id: `susp_${e.id}`,
        kind: 'suspense_account',
        severity: 'medium',
        entryIds: [e.id],
        title:
          lang === 'en'
            ? `Unresolved suspense account (${e.accountNum})`
            : lang === 'zh'
              ? `未结转暂记账户 (${e.accountNum})`
              : `Compte d’attente non soldé (${e.accountNum})`,
        detail: `${e.pieceRef} · ${e.label} (${e.amount.toFixed(2)})`,
      });
    }
  }

  // 3. Benford's Law deviation
  const benford = computeBenfordAnalysis(entries);
  if (benford.riskLevel !== 'normal') {
    const topDeviations = benford.digits
      .filter((d) => Math.abs(d.diffPct) >= 8)
      .map((d) => `${d.digit}: ${d.observedPct}% vs ${d.expectedPct}%`)
      .join(' · ');
    anomalies.push({
      id: 'benford_alert',
      kind: 'benford_deviation',
      severity: benford.riskLevel === 'anomaly' ? 'high' : 'low',
      entryIds: [],
      title:
        lang === 'en'
          ? `Benford's Law dispersion (MAD ${benford.mad})`
          : lang === 'zh'
            ? `本福特定律分布偏离 (MAD ${benford.mad})`
            : `Écart statistique Loi de Benford (MAD ${benford.mad})`,
      detail: topDeviations || `n=${benford.sampleSize}`,
    });
  }

  return anomalies;
}

export function anonymizeCloseGapForCloudAi(
  entry: AccountingEntry,
  companyName: string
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
  register(companyName, '[ENTREPRISE_1]');
  register(entry.party, '[TIERS_01]');
  register(entry.pieceRef, '[RÉF_COMPTE_X]');

  const scrub = (txt: string) => {
    let out = txt || '';
    const sorted = [...tokenMap].sort(
      (a, b) => b.original.length - a.original.length
    );
    for (const pair of sorted) {
      const esc = pair.original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(esc, 'gi'), pair.token);
    }
    out = out.replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g, '[IBAN_MASQUÉ]');
    out = out.replace(/\b\d{1,6}[.,]\d{2}\s*(?:€|EUR|\$|USD)?/g, '[MONTANT_X]');
    return out;
  };

  const maskedPayload = [
    `Source: ${entry.source} | Journal: ${entry.journalCode} | Compte: ${entry.accountNum}`,
    `Date: ${entry.entryDate} | Tiers: [TIERS_01] | Entreprise: [ENTREPRISE_1]`,
    `Montant: [MONTANT_X] | Libellé anonymisé: ${scrub(entry.label)}`,
    `Statut lettrage: ${entry.status}`,
  ].join('\n');

  return { maskedPayload, tokenMap };
}

export function exportFecEntriesCsv(
  entries: AccountingEntry[],
  fiscalYear: string
): void {
  const header = [
    'JournalCode',
    'JournalLib',
    'EcritureNum',
    'EcritureDate',
    'CompteNum',
    'CompteLib',
    'CompAuxLib',
    'PieceRef',
    'EcritureLib',
    'Debit',
    'Credit',
    'EcritureLet',
    'StatutAudit',
  ];
  const rows = entries.map((e, idx) => [
    e.journalCode,
    e.source.toUpperCase(),
    String(idx + 1).padStart(5, '0'),
    e.entryDate.replace(/-/g, ''),
    e.accountNum,
    e.accountLabel.replace(/;/g, ','),
    e.party.replace(/;/g, ','),
    e.pieceRef.replace(/;/g, ','),
    e.label.replace(/;/g, ','),
    e.debit.toFixed(2),
    e.credit.toFixed(2),
    e.lettrageCode || '',
    e.status,
  ]);
  const content = '\uFEFF' + [header, ...rows].map((r) => r.join('|')).join('\n');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `FEC_${fiscalYear || '2026'}_maestro.txt`;
  a.click();
  URL.revokeObjectURL(url);
}
