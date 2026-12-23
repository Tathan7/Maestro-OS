import { useState, type ChangeEvent } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  Database,
  Download,
  Lock,
  Printer,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { ComptaState, ComptaTab, LangCode, ProjectData } from '../types/maestro';
import {
  DEFAULT_COMPTA_STATE,
  EMPTY_MAESTRO_PROJECT,
  fmtMoney,
  SAMPLE_COMPTA_STATE,
} from '../data/presets';
import { useI18n } from '../i18n/translations';
import { extractBalanceRows } from '../utils/fileExtractor';
import {
  loadPrivacyMode,
  SAMPLE_DEMO_EXPENSES,
  saveExpenseItems,
  savePrivacyMode,
  type ComptaPrivacyMode,
} from '../utils/comptaExpensesEngine';
import {
  appendAuditTrailEvent,
  clearAuditTrail,
  exportFecEntriesCsv,
  loadAuditTrail,
  loadCloseEntries,
  runAutoLettrage,
  SAMPLE_CLOSE_ENTRIES,
  saveCloseEntries,
  type AccountingEntry,
  type AuditTrailEvent,
} from '../utils/comptaCloseEngine';
import { ComptaCloseTab } from './ComptaCloseTab';
import { ComptaExpensesTab } from './ComptaExpensesTab';
import { EconometricsLabCard } from './EconometricsLabCard';
import { SimpleVocabBanner, VocabularyToggle } from './VocabularyToggle';
import { getComptaVocabHint, useVocabularyMode } from '../utils/vocabularyMode';

interface ComptaStudioModalProps {
  isOpen: boolean;
  activeTab: ComptaTab;
  comptaState: ComptaState;
  projectData?: ProjectData;
  onChangeTab: (tab: ComptaTab) => void;
  onUpdateField: <K extends keyof ComptaState>(key: K, value: ComptaState[K]) => void;
  onBulkUpdate: (patch: Partial<ComptaState>) => void;
  onInjectToProject: () => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

const STATEMENT_TABS: ComptaTab[] = ['pnl', 'bilan', 'payslip', 'amort'];

const WORKSHOPS: Array<{
  id: string;
  targetTab: ComptaTab;
  labelKey: string;
  matches: (tab: ComptaTab) => boolean;
}> = [
  {
    id: 'close',
    targetTab: 'close',
    labelKey: 'compta.workshop.close',
    matches: (tab) => tab === 'close',
  },
  {
    id: 'expenses',
    targetTab: 'expenses',
    labelKey: 'compta.workshop.expenses',
    matches: (tab) => tab === 'expenses',
  },
  {
    id: 'vat',
    targetTab: 'vat',
    labelKey: 'compta.workshop.vat',
    matches: (tab) => tab === 'vat',
  },
  {
    id: 'statements',
    targetTab: 'pnl',
    labelKey: 'compta.workshop.statements',
    matches: (tab) => STATEMENT_TABS.includes(tab),
  },
  {
    id: 'quant',
    targetTab: 'quant',
    labelKey: 'compta.workshop.quant',
    matches: (tab) => tab === 'quant',
  },
];

export function ComptaStudioModal({
  isOpen,
  activeTab,
  comptaState,
  projectData,
  onChangeTab,
  onUpdateField,
  onBulkUpdate,
  onInjectToProject,
  onToast,
  onClose,
}: ComptaStudioModalProps) {
  const { lang, t } = useI18n();
  const { vocabMode } = useVocabularyMode();
  const comptaVocabHint = getComptaVocabHint(lang as LangCode, vocabMode);
  const [privacyMode, setPrivacyMode] = useState<ComptaPrivacyMode>(() =>
    loadPrivacyMode()
  );
  const [closeEntries, setCloseEntries] = useState<AccountingEntry[]>(() =>
    loadCloseEntries()
  );
  const [auditTrail, setAuditTrail] = useState<AuditTrailEvent[]>(() =>
    loadAuditTrail()
  );
  const [syncNonce, setSyncNonce] = useState(0);

  if (!isOpen) return null;

  function refreshAuditTrail() {
    setAuditTrail(loadAuditTrail());
  }

  function handleChangePrivacyMode(mode: ComptaPrivacyMode) {
    setPrivacyMode(mode);
    savePrivacyMode(mode);
  }

  function handleLoadSampleData() {
    onBulkUpdate(SAMPLE_COMPTA_STATE);
    const sampleClose = runAutoLettrage(SAMPLE_CLOSE_ENTRIES);
    saveCloseEntries(sampleClose);
    setCloseEntries(sampleClose);
    saveExpenseItems(SAMPLE_DEMO_EXPENSES);
    appendAuditTrailEvent({
      actor: t('comptaClose.actorLocal'),
      action: t('compta.loadSampleBtn'),
      detail: SAMPLE_COMPTA_STATE.companyName,
    });
    refreshAuditTrail();
    setSyncNonce((n) => n + 1);
    onToast(t('compta.sampleLoadedToast'));
  }

  function handleClearAll() {
    onBulkUpdate(DEFAULT_COMPTA_STATE);
    saveCloseEntries([]);
    setCloseEntries([]);
    saveExpenseItems([]);
    clearAuditTrail();
    setAuditTrail([]);
    setSyncNonce((n) => n + 1);
    onToast(t('compta.clearedAllToast'));
  }

  const cur = comptaState.currency;

  function numInput(
    label: string,
    key: keyof ComptaState,
    step?: string,
    min?: number,
    max?: number
  ) {
    const rawVal = Number(comptaState[key]);
    return (
      <div className="mb-2.5">
        <label className="block font-mono-tabular text-[10px] uppercase tracking-[0.07em] text-[#94A3B8] mb-1">
          {label}
        </label>
        <input
          type="number"
          step={step}
          min={min}
          max={max}
          placeholder="0,00"
          value={rawVal === 0 ? '' : rawVal}
          onChange={(e) =>
            onUpdateField(
              key,
              (parseFloat(e.target.value) || 0) as ComptaState[typeof key]
            )
          }
          className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] placeholder:text-zinc-600 font-mono-tabular tabular-nums outline-none focus:border-emerald-500/50"
        />
      </div>
    );
  }

  function textInput(label: string, key: keyof ComptaState, placeholder = '') {
    return (
      <div className="mb-2.5">
        <label className="block font-mono-tabular text-[10px] uppercase tracking-[0.07em] text-[#94A3B8] mb-1">
          {label}
        </label>
        <input
          type="text"
          placeholder={placeholder}
          value={String(comptaState[key])}
          onChange={(e) =>
            onUpdateField(key, e.target.value as ComptaState[typeof key])
          }
          className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] placeholder:text-zinc-600 font-mono-tabular outline-none focus:border-emerald-500/50"
        />
      </div>
    );
  }

  function handleExportJournalCSV() {
    const vatCollected = comptaState.vatSalesHT * (comptaState.vatSalesRate / 100);
    const salesTTC = comptaState.vatSalesHT + vatCollected;
    const vatDeductible =
      comptaState.vatPurchasesHT * (comptaState.vatPurchasesRate / 100);
    const purchasesTTC = comptaState.vatPurchasesHT + vatDeductible;

    const rows = [
      [
        t('compta.csv.colJournal'),
        t('compta.csv.colDate'),
        t('compta.csv.colAccount'),
        t('compta.csv.colAccLabel'),
        t('compta.csv.colEntryLabel'),
        t('compta.csv.colDebit'),
        t('compta.csv.colCredit'),
      ],
      ['VE', `${comptaState.fiscalYear}-12-31`, '411000', t('compta.csv.clientsAcc'), t('compta.csv.clientsDesc'), salesTTC.toFixed(2), '0.00'],
      ['VE', `${comptaState.fiscalYear}-12-31`, '706000', t('compta.csv.salesAcc'), t('compta.csv.salesDesc'), '0.00', comptaState.vatSalesHT.toFixed(2)],
      ['VE', `${comptaState.fiscalYear}-12-31`, '445710', t('compta.csv.vatCollAcc'), t('compta.csv.vatCollDesc'), '0.00', vatCollected.toFixed(2)],
      ['AC', `${comptaState.fiscalYear}-12-31`, '607000', t('compta.csv.purchAcc'), t('compta.csv.purchDesc'), comptaState.vatPurchasesHT.toFixed(2), '0.00'],
      ['AC', `${comptaState.fiscalYear}-12-31`, '445660', t('compta.csv.vatDedAcc'), t('compta.csv.vatDedDesc'), vatDeductible.toFixed(2), '0.00'],
      ['AC', `${comptaState.fiscalYear}-12-31`, '401000', t('compta.csv.suppAcc'), t('compta.csv.suppDesc'), '0.00', purchasesTTC.toFixed(2)],
    ];
    const csvContent = '\uFEFF' + rows.map((r) => r.join(';')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `journal_pcg_fec_${comptaState.fiscalYear || '2026'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast(t('compta.toastCsv'));
  }

  async function importBalanceFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await extractBalanceRows(file);
      let s707 = 0;
      let s706 = 0;
      let c60 = 0;
      let c61 = 0;
      let c63 = 0;
      let c64 = 0;
      let c68 = 0;

      rows.forEach((parts) => {
        if (parts.length < 2) return;
        const accountIdx = parts.findIndex((p) => /^[1-7]\d{1,7}$/.test(p.trim()));
        const codeIdx = accountIdx >= 0 ? accountIdx : 0;
        const code = (parts[codeIdx] || '').trim();
        if (!/^[1-7]\d/.test(code)) return;

        const nums = parts
          .slice(codeIdx + 1)
          .map((x) =>
            parseFloat(
              x
                .replace(/[\s\u00a0]/g, '')
                .replace(/€/g, '')
                .replace(',', '.')
            )
          )
          .filter((n) => !Number.isNaN(n) && n !== 0);

        const amount = nums.length ? Math.abs(nums[nums.length - 1]) : 0;
        if (amount <= 0) return;

        if (code.startsWith('707')) s707 += amount;
        else if (code.startsWith('70')) s706 += amount;
        else if (code.startsWith('60')) c60 += amount;
        else if (code.startsWith('61') || code.startsWith('62')) c61 += amount;
        else if (code.startsWith('63')) c63 += amount;
        else if (code.startsWith('64')) c64 += amount;
        else if (code.startsWith('68')) c68 += amount;
      });

      if (s707 + s706 + c60 + c64 > 0) {
        onBulkUpdate({
          salesGoods: s707,
          salesServices: s706,
          costGoods: c60,
          externalCharges: c61,
          taxesDuties: c63,
          payrollTotal: c64,
          depreciation: c68,
        });
        onToast(t('compta.toastImported', { title: file.name }));
      } else {
        onToast(t('compta.toastImported', { title: file.name }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('compta.readError');
      onToast(msg);
    } finally {
      e.target.value = '';
    }
  }

  // Computed financials for PnL & Bilan
  const caTotal = comptaState.salesGoods + comptaState.salesServices;
  const margeComm = comptaState.salesGoods - comptaState.costGoods;
  const valeurAjoutee =
    caTotal - comptaState.costGoods - comptaState.externalCharges;
  const ebe =
    valeurAjoutee - comptaState.taxesDuties - comptaState.payrollTotal;
  const rex = ebe - comptaState.depreciation;
  const rcai = rex + comptaState.financialNet;
  const isAmount = rcai > 0 ? rcai * (comptaState.corpTaxRate / 100) : 0;
  const netResult = rcai - isAmount;
  const ebeMargin = caTotal > 0 ? ((ebe / caTotal) * 100).toFixed(1) : '0.0';
  const netMargin =
    caTotal > 0 ? ((netResult / caTotal) * 100).toFixed(1) : '0.0';

  // Computed payslip
  const hourlyRate = comptaState.baseGross / 151.67;
  const overtimePay =
    comptaState.overtimeHours *
    hourlyRate *
    (1 + comptaState.overtimeRate / 100);
  const totalGross =
    comptaState.baseGross +
    overtimePay +
    comptaState.bonusGross +
    comptaState.benefitInKind;
  const empDeductions = totalGross * (comptaState.empContribRate / 100);
  const employerCharges =
    totalGross * (comptaState.employerContribRate / 100);
  const netBeforeTax = totalGross - empDeductions;
  const netImposable = netBeforeTax + totalGross * 0.029;
  const pasAmount = netImposable * (comptaState.pasRate / 100);
  const netPaid = netBeforeTax - pasAmount;
  const totalEmployerCost = totalGross + employerCharges;

  // Computed VAT
  const vatCollected = comptaState.vatSalesHT * (comptaState.vatSalesRate / 100);
  const salesTTC = comptaState.vatSalesHT + vatCollected;
  const vatDeductible =
    comptaState.vatPurchasesHT * (comptaState.vatPurchasesRate / 100);
  const purchasesTTC = comptaState.vatPurchasesHT + vatDeductible;
  const vatDue = vatCollected - vatDeductible - comptaState.vatCreditPrev;

  // Computed Bilan
  const totalActif =
    comptaState.fixedAssetsNet +
    comptaState.inventoryVal +
    comptaState.receivablesClients +
    comptaState.cashBank;
  const capitauxPropres =
    comptaState.shareCapital + comptaState.reservesRetained + netResult;
  const totalPassif =
    capitauxPropres +
    comptaState.financialDebt +
    comptaState.payablesSuppliers +
    comptaState.taxSocialDebt;
  const frng =
    capitauxPropres + comptaState.financialDebt - comptaState.fixedAssetsNet;
  const bfr =
    comptaState.inventoryVal +
    comptaState.receivablesClients -
    (comptaState.payablesSuppliers + comptaState.taxSocialDebt);
  const tresoNette = frng - bfr;

  // Computed Amortization
  const years = Math.max(1, Math.min(20, Math.round(comptaState.assetYears)));
  const annualLinear = comptaState.assetValueHT / years;
  const amortRows: Array<{
    year: number;
    base: number;
    dotation: number;
    cumul: number;
    vnc: number;
  }> = [];
  let amortCumul = 0;
  for (let y = 1; y <= years; y++) {
    let dotation = annualLinear;
    if (comptaState.assetMethod === 'degressif') {
      const coeff = years <= 4 ? 1.25 : years <= 6 ? 1.75 : 2.25;
      const rateDeg = (1 / years) * coeff;
      const remaining = comptaState.assetValueHT - amortCumul;
      const remYears = years - y + 1;
      dotation = Math.max(remaining * rateDeg, remaining / remYears);
    }
    amortCumul += dotation;
    amortRows.push({
      year: y,
      base: comptaState.assetValueHT,
      dotation,
      cumul: amortCumul,
      vnc: Math.max(0, comptaState.assetValueHT - amortCumul),
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('compta.title')}
      className="maestro-modal-backdrop fixed inset-0 z-55 bg-[#0A0C12]/82 backdrop-blur-md flex items-center justify-center p-4 pt-20 md:p-6 md:pt-20"
    >
      <div className="maestro-surface-card w-full max-w-[1240px] max-h-[calc(100vh-96px)] h-[90vh] bg-[var(--surface-card)] border border-[var(--surface-border)] rounded-2xl flex flex-col overflow-hidden shadow-2xl select-text">
        <div className="px-5 py-3.5 border-b border-[var(--surface-border)] flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-card)]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-[var(--theme-main)] shrink-0" />
            <span className="font-mono-tabular text-xs font-bold tracking-[0.14em] text-[var(--text-primary)]">
              {t('compta.title')}
            </span>
            <span className="hidden sm:inline font-mono-tabular text-[10px] px-2 py-0.5 rounded bg-[var(--surface-canvas)] border border-[var(--surface-border)] text-[var(--text-secondary)] tracking-wider">
              {t('compta.badge')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <VocabularyToggle variant="compact" />
            <button
              type="button"
              onClick={handleLoadSampleData}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#94A3B8] border border-white/10 bg-white/[0.04] hover:text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Database className="w-3 h-3 shrink-0" />
              <span>{t('compta.loadSampleBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#94A3B8] border border-white/10 bg-white/[0.04] hover:text-rose-300 hover:border-rose-400/30 cursor-pointer whitespace-nowrap transition-colors"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>{t('compta.clearAllBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleExportJournalCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#E2E8F0] border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span>{t('compta.exportCsv')}</span>
            </button>
            <button
              type="button"
              onClick={onInjectToProject}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#E2E8F0] border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Check className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span>{t('compta.inject')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-950 bg-white hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t('compta.print')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs text-[#94A3B8] border border-white/10 hover:bg-white/[0.06] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t('compta.close')}</span>
            </button>
          </div>
        </div>

        <div className="px-5 py-2.5 border-b border-[var(--surface-border)] bg-[var(--surface-canvas)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular uppercase tracking-wider text-[var(--text-secondary)] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span>{t('comptaExp.shieldTitle')}</span>
            </span>
            <span className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-md text-[10px] font-mono-tabular border border-[var(--surface-border)] bg-[var(--surface-card)] text-[var(--text-primary)]">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  privacyMode === 'local_airgap' ? 'bg-[var(--theme-main)]' : 'bg-sky-400'
                }`}
              />
              {privacyMode === 'local_airgap' ? (
                <Lock className="w-3 h-3 text-[var(--text-secondary)] shrink-0" />
              ) : (
                <ShieldCheck className="w-3 h-3 text-[var(--text-secondary)] shrink-0" />
              )}
              <span>
                {privacyMode === 'local_airgap'
                  ? t('comptaExp.modeLocalBadge')
                  : t('comptaExp.modePiiBadge')}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleChangePrivacyMode('local_airgap')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                privacyMode === 'local_airgap'
                  ? 'theme-pill-active font-semibold'
                  : 'bg-[var(--surface-card)] border-[var(--surface-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('comptaExp.modeLocal')}
            </button>
            <button
              type="button"
              onClick={() => handleChangePrivacyMode('pii_anonymized')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                privacyMode === 'pii_anonymized'
                  ? 'theme-pill-active font-semibold'
                  : 'bg-[var(--surface-card)] border-[var(--surface-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t('comptaExp.modePii')}
            </button>
          </div>
        </div>

        <div className="flex gap-1.5 px-5 py-2.5 border-b border-[var(--surface-border)] bg-[var(--surface-canvas)] overflow-x-auto">
          {WORKSHOPS.map((ws) => {
            const active = ws.matches(activeTab);
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => {
                  if (ws.id === 'vat') {
                    setCloseEntries(loadCloseEntries());
                    refreshAuditTrail();
                  }
                  if (ws.id === 'statements' && STATEMENT_TABS.includes(activeTab)) {
                    return;
                  }
                  onChangeTab(ws.targetTab);
                }}
                className={`font-mono-tabular px-3.5 py-2 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  active
                    ? 'theme-pill-active'
                    : 'bg-[var(--surface-card)] border-[var(--surface-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t(ws.labelKey)}
              </button>
            );
          })}
        </div>

        {STATEMENT_TABS.includes(activeTab) && (
          <div className="flex flex-wrap items-center gap-1.5 px-5 py-2 border-b border-[var(--surface-border)] bg-[var(--surface-canvas)]">
            {(
              [
                ['pnl', 'compta.tab.pnl'],
                ['bilan', 'compta.tab.bilan'],
                ['payslip', 'compta.tab.payslip'],
                ['amort', 'compta.tab.amort'],
              ] as const
            ).map(([subId, labelKey]) => (
              <button
                key={subId}
                type="button"
                onClick={() => onChangeTab(subId)}
                className={`font-mono-tabular px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === subId
                    ? 'theme-pill-active font-semibold'
                    : 'bg-[var(--surface-card)] border-[var(--surface-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <SimpleVocabBanner hint={comptaVocabHint} />
          <div
            className={
              activeTab === 'close' || activeTab === 'expenses' || activeTab === 'quant'
                ? 'block'
                : 'grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-5 items-start'
            }
          >
          {/* WORKSHOP 1: CONTINUOUS CLOSE & LETTRAGE */}
          {activeTab === 'close' && (
            <ComptaCloseTab
              key={`close-${syncNonce}`}
              companyName={comptaState.companyName}
              fiscalYear={comptaState.fiscalYear}
              currency={comptaState.currency}
              privacyMode={privacyMode}
              onEntriesUpdated={setCloseEntries}
              onAuditEvent={refreshAuditTrail}
              onToast={onToast}
            />
          )}
          {/* TAB 1: PNL */}
          {activeTab === 'pnl' && (
            <>
              <div className="bg-white/[0.02] border border-white/10 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-1">
                  {t('compta.quickInputTitle')}
                </h3>
                <p className="text-[11px] text-zinc-400 mb-3">{t('compta.quickInputSub')}</p>
                <label className="flex items-center justify-center gap-2 border border-dashed border-white/25 bg-white/[0.02] hover:border-white/60 hover:bg-white/[0.05] rounded-lg p-3 text-xs text-zinc-200 cursor-pointer mb-4">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('compta.importBalance')}</span>
                  <input
                    type="file"
                    accept=".csv,.txt,.xlsx,.xls"
                    className="hidden"
                    onChange={(e) => void importBalanceFile(e)}
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_0.9fr_0.7fr] gap-3">
                  {textInput(t('compta.company'), 'companyName', t('compta.ph.company'))}
                  {textInput(t('compta.fiscalYear'), 'fiscalYear', t('compta.ph.fiscalYear'))}
                  <div className="mb-2.5">
                    <label className="block font-mono-tabular text-[10px] uppercase tracking-[0.07em] text-[#94A3B8] mb-1">
                      {t('compta.currency')}
                    </label>
                    <select
                      value={comptaState.currency}
                      onChange={(e) => onUpdateField('currency', e.target.value)}
                      className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] font-mono-tabular outline-none focus:border-emerald-500/50"
                    >
                      <option value="€">EUR (€)</option>
                      <option value="$">USD ($)</option>
                      <option value="£">GBP (£)</option>
                      <option value="CHF">CHF</option>
                      <option value="¥">CNY (¥)</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.salesGoods'), 'salesGoods')}
                  {numInput(t('compta.salesServices'), 'salesServices')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.costGoods'), 'costGoods')}
                  {numInput(t('compta.externalCharges'), 'externalCharges')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.taxesDuties'), 'taxesDuties')}
                  {numInput(t('compta.payrollTotal'), 'payrollTotal')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.depreciation'), 'depreciation')}
                  {numInput(t('compta.financialNet'), 'financialNet')}
                </div>
                {numInput(t('compta.corpTaxRate'), 'corpTaxRate', '0.5')}
              </div>

              <div
                id="compta-print-target"
                className="bg-[#0b0c10] border border-white/15 rounded-xl p-5 space-y-4"
              >
                <div className="flex justify-between items-start border-b border-white/12 pb-3">
                  <div>
                    <div className="font-mono-tabular text-[10px] text-[#94A3B8] tracking-[0.12em]">
                      {t('compta.tab.pnl')}
                    </div>
                    <div className="text-lg font-semibold text-white mt-1">
                      {comptaState.companyName.trim() || (
                        <span className="text-zinc-500 font-normal">{t('compta.ph.company')}</span>
                      )}
                    </div>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[#94A3B8] text-right">
                    <div>{comptaState.fiscalYear.trim() || '—'}</div>
                    <div className={`${netResult >= 0 ? 'text-emerald-300' : 'text-rose-300'} mt-0.5`}>
                      {t('compta.ebeShort')}: {ebeMargin}% · {t('compta.netShort')}: {netMargin}%
                    </div>
                  </div>
                </div>

                {/* Native SVG SIG Cascade Chart */}
                {(() => {
                  const steps = [
                    { label: t('compta.sig.ca'), value: caTotal, color: '#38bdf8' },
                    { label: t('compta.sig.va'), value: valeurAjoutee, color: '#818cf8' },
                    { label: t('compta.sig.ebe'), value: ebe, color: '#34d399' },
                    { label: t('compta.sig.rex'), value: rex, color: '#10b981' },
                    { label: t('compta.sig.rn'), value: netResult, color: netResult >= 0 ? '#6ee7b7' : '#f43f5e' },
                  ];
                  const maxAbs = Math.max(
                    1,
                    ...steps.map((s) => Math.abs(s.value))
                  );
                  const baselineY = 92;
                  const chartHeight = 132;
                  return (
                    <div className="rounded-xl border border-white/[0.08] bg-[#121621]/72 p-3.5">
                      <div className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-zinc-400 mb-2">
                        {t('compta.sigChartTitle')}
                      </div>
                      <svg
                        viewBox={`0 0 500 ${chartHeight}`}
                        className="w-full h-36 overflow-visible"
                        role="img"
                        aria-label={t('compta.sigChartTitle')}
                      >
                        <line x1="12" y1={baselineY} x2="488" y2={baselineY} stroke="rgba(255,255,255,0.18)" strokeDasharray="3 3" />
                        {steps.map((step, idx) => {
                          const slotW = 94;
                          const x = 18 + idx * slotW;
                          const barW = 54;
                          const h = Math.max(4, Math.round((Math.abs(step.value) / maxAbs) * 68));
                          const y = step.value >= 0 ? baselineY - h : baselineY;
                          const pctText = caTotal ? `${((step.value / caTotal) * 100).toFixed(0)}%` : '0%';
                          return (
                            <g key={step.label}>
                              <rect
                                x={x}
                                y={y}
                                width={barW}
                                height={h}
                                rx={6}
                                fill={step.color}
                                fillOpacity={0.85}
                              />
                              <text
                                x={x + barW / 2}
                                y={step.value >= 0 ? y - 6 : y + h + 11}
                                textAnchor="middle"
                                fill="#e4e4e7"
                                fontSize="9.5"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {fmtMoney(step.value, cur)}
                              </text>
                              <text
                                x={x + barW / 2}
                                y={118}
                                textAnchor="middle"
                                fill="#a1a1aa"
                                fontSize="10"
                                fontWeight="600"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {step.label} ({pctText})
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  );
                })()}

                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2 text-left">{t('compta.col.sig')}</th>
                      <th className="py-2 px-2 text-right">{cur}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.pctCa')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    <tr className="bg-white/[0.03] font-semibold text-white">
                      <td className="py-2 px-2">{t('compta.caTotal')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(caTotal, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">100.0%</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 text-zinc-300">{t('compta.grossMargin')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(margeComm, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">
                        {caTotal ? ((margeComm / caTotal) * 100).toFixed(1) : '0.0'}%
                      </td>
                    </tr>
                    <tr className="bg-white/[0.03] font-semibold text-white">
                      <td className="py-2 px-2">{t('compta.va')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(valeurAjoutee, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">
                        {caTotal ? ((valeurAjoutee / caTotal) * 100).toFixed(1) : '0.0'}%
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 text-zinc-400">— {t('compta.taxesDuties')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">-{fmtMoney(comptaState.taxesDuties, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 text-zinc-400">— {t('compta.payrollTotal')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">-{fmtMoney(comptaState.payrollTotal, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr className="bg-white/[0.03] font-semibold text-white">
                      <td className="py-2 px-2">{t('compta.ebe')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(ebe, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{ebeMargin}%</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 text-zinc-400">— {t('compta.depreciation')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">-{fmtMoney(comptaState.depreciation, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr className="bg-white/[0.03] font-semibold text-white">
                      <td className="py-2 px-2">{t('compta.rex')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(rex, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">
                        {caTotal ? ((rex / caTotal) * 100).toFixed(1) : '0.0'}%
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 text-zinc-300">+/— {t('compta.financialNet')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.financialNet, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 text-zinc-300">{t('compta.rcai')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(rcai, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 text-zinc-400">— {t('compta.corpTax')} ({comptaState.corpTaxRate}%)</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">-{fmtMoney(isAmount, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr className="bg-emerald-400/10 font-semibold text-emerald-400">
                      <td className="py-2.5 px-2">{t('compta.netResult')}</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">{fmtMoney(netResult, cur)}</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">{netMargin}%</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* TAB 2: PAYSLIP */}
          {activeTab === 'payslip' && (
            <>
              <div className="bg-white/[0.02] border border-white/10 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-3">
                  {t('compta.tab.payslip')}
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  {textInput(t('compta.employee'), 'empName', t('compta.ph.employee'))}
                  {textInput(t('compta.roleQualif'), 'empRole', t('compta.ph.role'))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {textInput(t('compta.payPeriod'), 'payPeriod', t('compta.ph.payPeriod'))}
                  {textInput(t('compta.siret'), 'empSiret', t('compta.ph.siret'))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.baseGross'), 'baseGross')}
                  {numInput(t('compta.bonusGross'), 'bonusGross')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.overtimeHours'), 'overtimeHours')}
                  {numInput(t('compta.overtimeRate'), 'overtimeRate')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.empContrib'), 'empContribRate', '0.5')}
                  {numInput(t('compta.employerContrib'), 'employerContribRate', '0.5')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.pasRate'), 'pasRate', '0.1')}
                  {numInput(t('compta.benefitInKind'), 'benefitInKind')}
                </div>
              </div>

              <div
                id="compta-print-target"
                className="bg-[#0b0c10] border border-white/15 rounded-xl p-5"
              >
                <div className="flex justify-between items-start border-b border-white/12 pb-3">
                  <div>
                    <div className="font-mono-tabular text-[10px] text-[#94A3B8] tracking-[0.12em]">
                      {t('compta.payslipPreview')}
                    </div>
                    <div className="text-base font-semibold text-white mt-1">
                      {comptaState.empName.trim() || (
                        <span className="text-zinc-500 font-normal">{t('compta.ph.employee')}</span>
                      )}{' '}
                      <span className="font-normal text-zinc-400">
                        {comptaState.empRole.trim() ? `— ${comptaState.empRole}` : ''}
                      </span>
                    </div>
                    <div className="font-mono-tabular text-[10px] text-zinc-400 mt-0.5">
                      {comptaState.companyName.trim() || t('compta.ph.company')} · {comptaState.empSiret.trim() || '—'}
                    </div>
                  </div>
                  <div className="font-mono-tabular text-xs text-[#E2E8F0] text-right">
                    {comptaState.payPeriod.trim() || '—'}
                  </div>
                </div>

                <table className="w-full border-collapse mt-3 text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2 text-left">{t('compta.col.item')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.base')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.employee')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.company')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    <tr>
                      <td className="py-2 px-2">{t('compta.baseGross')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(hourlyRate, cur)}/{t('compta.hoursUnit')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.baseGross, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.overtimeHours')} (+{comptaState.overtimeRate}%)</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{comptaState.overtimeHours} {t('compta.hoursUnit')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(overtimePay, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.bonusGross')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.bonusGross, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    {comptaState.benefitInKind > 0 && (
                      <tr>
                        <td className="py-2 px-2">{t('compta.benefitInKind')}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.benefitInKind, cur)}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      </tr>
                    )}
                    <tr className="bg-white/[0.03] font-semibold text-white">
                      <td className="py-2 px-2">{t('compta.grossTotal')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(totalGross, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.empContrib')} / {t('compta.employerContrib')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">
                        {comptaState.empContribRate}% / {comptaState.employerContribRate}%
                      </td>
                      <td className="py-2 px-2 text-right font-mono-tabular">-{fmtMoney(empDeductions, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(employerCharges, cur)}</td>
                    </tr>
                    <tr className="bg-white/[0.03] font-semibold text-white">
                      <td className="py-2 px-2">{t('compta.netBeforeTax')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(netBeforeTax, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.withholdingLine')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">
                        {comptaState.pasRate}% ({fmtMoney(netImposable, cur)})
                      </td>
                      <td className="py-2 px-2 text-right font-mono-tabular">-{fmtMoney(pasAmount, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr className="bg-emerald-400/10 font-semibold text-emerald-400">
                      <td className="py-2.5 px-2">{t('compta.netPaid')}</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">{fmtMoney(netPaid, cur)}</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">
                        {t('compta.totalEmployerCost')}: {fmtMoney(totalEmployerCost, cur)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="font-mono-tabular text-[10px] text-zinc-400 mt-5 tracking-[0.1em]">
                  {t('compta.journalPreview')}
                </div>
                <table className="w-full border-collapse mt-2 text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2 text-left">{t('compta.col.account')}</th>
                      <th className="py-2 px-2 text-left">{t('compta.col.label')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.debit')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.credit')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">641000</td>
                      <td className="py-2 px-2">{t('compta.grossTotal')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(totalGross, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">645000</td>
                      <td className="py-2 px-2">{t('compta.employerContrib')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(employerCharges, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">421000</td>
                      <td className="py-2 px-2">{t('compta.netPaid')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(netPaid, cur)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">431000</td>
                      <td className="py-2 px-2">{t('compta.socialOrganisms')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">
                        {fmtMoney(empDeductions + employerCharges, cur)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">442100</td>
                      <td className="py-2 px-2">{t('compta.withholdingLine')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(pasAmount, cur)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* TAB 3: VAT */}
          {activeTab === 'vat' && (
            <>
              <div className="bg-white/[0.02] border border-white/10 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-3">
                  {t('compta.tab.vat')}
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.vatSalesHt'), 'vatSalesHT')}
                  <div className="mb-2.5">
                    <label className="block font-mono-tabular text-[10px] uppercase tracking-[0.07em] text-zinc-400 mb-1">
                      {t('compta.vatSalesRate')}
                    </label>
                    <select
                      value={comptaState.vatSalesRate}
                      onChange={(e) =>
                        onUpdateField('vatSalesRate', parseFloat(e.target.value) || 0)
                      }
                      className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] font-mono-tabular outline-none focus:border-emerald-400"
                    >
                      <option value={20}>20%</option>
                      <option value={10}>10%</option>
                      <option value={5.5}>5.5%</option>
                      <option value={5}>5%</option>
                      <option value={0}>0%</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.vatPurchasesHt'), 'vatPurchasesHT')}
                  {numInput(t('compta.vatPurchasesRate'), 'vatPurchasesRate', '0.5')}
                </div>
                {numInput(t('compta.vatCreditPrev'), 'vatCreditPrev')}
              </div>

              <div
                id="compta-print-target"
                className="bg-[#0b0c10] border border-white/15 rounded-xl p-5"
              >
                <div className="font-mono-tabular text-[10px] text-[#94A3B8] tracking-[0.12em]">
                  {t('compta.tab.vat')}
                </div>
                <table className="w-full border-collapse mt-3 text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2 text-left">{t('compta.col.vat')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.ht')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.vatAmt')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.ttc')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    <tr>
                      <td className="py-2 px-2">{t('compta.vatCollected')} ({comptaState.vatSalesRate}%)</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.vatSalesHT, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(vatCollected, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(salesTTC, cur)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.vatDeductible')} ({comptaState.vatPurchasesRate}%)</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.vatPurchasesHT, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">-{fmtMoney(vatDeductible, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(purchasesTTC, cur)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.vatCreditPrev')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">-{fmtMoney(comptaState.vatCreditPrev, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr className="bg-emerald-500/10 font-semibold text-emerald-300">
                      <td className="py-2.5 px-2">
                        {vatDue >= 0 ? t('compta.vatDue') : t('compta.vatCredit')}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">{fmtMoney(Math.abs(vatDue), cur)}</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                  </tbody>
                </table>

                <div className="font-mono-tabular text-[10px] text-zinc-400 mt-5 tracking-[0.1em]">
                  {t('compta.journalPreview')}
                </div>
                <table className="w-full border-collapse mt-2 text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2 text-left">{t('compta.col.account')}</th>
                      <th className="py-2 px-2 text-left">{t('compta.col.label')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.debit')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.col.credit')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">411000</td>
                      <td className="py-2 px-2">411 · {t('compta.receivablesClients')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(salesTTC, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">706000</td>
                      <td className="py-2 px-2">{t('compta.vatSalesHt')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.vatSalesHT, cur)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">445710</td>
                      <td className="py-2 px-2">{t('compta.vatCollected')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(vatCollected, cur)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">607000</td>
                      <td className="py-2 px-2">{t('compta.vatPurchasesHt')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.vatPurchasesHT, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">445660</td>
                      <td className="py-2 px-2">{t('compta.vatDeductible')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(vatDeductible, cur)}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2 font-mono-tabular">401000</td>
                      <td className="py-2 px-2">401 · {t('compta.payablesSuppliers')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">—</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(purchasesTTC, cur)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Interactive General Ledger & Timestamped Audit Trail (Workshop 3) */}
              <div className="lg:col-span-2 grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-5">
                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#94A3B8]" />
                      <h3 className="text-sm font-semibold text-white">
                        {t('compta.ledgerTitle')}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        exportFecEntriesCsv(closeEntries, comptaState.fiscalYear);
                        onToast(t('comptaClose.fecExported'));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#E2E8F0] border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#94A3B8]" />
                      <span>{t('comptaClose.exportFecBtn')}</span>
                    </button>
                  </div>

                  {closeEntries.length === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-500 border border-dashed border-white/10 rounded-xl">
                      {t('compta.ledgerEmpty')}
                    </div>
                  ) : (
                    <div className="overflow-x-auto max-h-[300px] overflow-y-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                            <th className="py-2 px-2 text-left">{t('compta.csv.colDate')}</th>
                            <th className="py-2 px-2 text-left">{t('compta.csv.colJournal')}</th>
                            <th className="py-2 px-2 text-left">{t('compta.col.account')}</th>
                            <th className="py-2 px-2 text-left">{t('compta.col.label')}</th>
                            <th className="py-2 px-2 text-right">{t('compta.col.debit')}</th>
                            <th className="py-2 px-2 text-right">{t('compta.col.credit')}</th>
                            <th className="py-2 px-2 text-right">{t('compta.col.lettrage')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {closeEntries.slice(0, 30).map((entry) => (
                            <tr key={entry.id} className="hover:bg-white/[0.02]">
                              <td className="py-1.5 px-2 font-mono-tabular text-zinc-400 whitespace-nowrap">
                                {entry.entryDate}
                              </td>
                              <td className="py-1.5 px-2 font-mono-tabular text-zinc-300">
                                {entry.journalCode}
                              </td>
                              <td className="py-1.5 px-2 font-mono-tabular text-[#E2E8F0]">
                                {entry.accountNum}
                              </td>
                              <td className="py-1.5 px-2 text-zinc-300 max-w-[220px] truncate">
                                {entry.party} — {entry.label}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono-tabular tabular-nums text-zinc-200">
                                {entry.debit > 0 ? fmtMoney(entry.debit, cur) : '—'}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono-tabular tabular-nums text-zinc-200">
                                {entry.credit > 0 ? fmtMoney(entry.credit, cur) : '—'}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono-tabular">
                                {entry.lettrageCode ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/35 text-emerald-300 text-[10px]">
                                    {entry.lettrageCode}
                                  </span>
                                ) : (
                                  <span className="text-zinc-500 text-[10px]">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#94A3B8]" />
                    <h3 className="text-sm font-semibold text-white">
                      {t('compta.auditTrailTitle')}
                    </h3>
                  </div>

                  {auditTrail.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-8 text-center border border-dashed border-white/10 rounded-xl">
                      {t('compta.auditTrailEmpty')}
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                      {auditTrail.slice(0, 30).map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-lg border border-white/[0.07] bg-[#0A0C12]/70 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-zinc-400">
                            <span className="text-[#E2E8F0] font-semibold">{ev.actor}</span>
                            <span>{ev.timestamp.replace('T', ' ').slice(0, 19)}</span>
                          </div>
                          <div className="font-medium text-white mt-0.5">{ev.action}</div>
                          <div className="text-[11px] text-zinc-400 truncate">{ev.detail}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* TAB 4: BILAN */}
          {activeTab === 'bilan' && (
            <>
              <div className="bg-white/[0.02] border border-white/10 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-3">
                  {t('compta.tab.bilan')}
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.fixedAssetsNet'), 'fixedAssetsNet')}
                  {numInput(t('compta.inventoryVal'), 'inventoryVal')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.receivablesClients'), 'receivablesClients')}
                  {numInput(t('compta.cashBank'), 'cashBank')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.shareCapital'), 'shareCapital')}
                  {numInput(t('compta.reservesRetained'), 'reservesRetained')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.financialDebt'), 'financialDebt')}
                  {numInput(t('compta.payablesSuppliers'), 'payablesSuppliers')}
                </div>
                {numInput(t('compta.taxSocialDebt'), 'taxSocialDebt')}
              </div>

              <div
                id="compta-print-target"
                className="bg-[#0b0c10] border border-white/15 rounded-xl p-5 space-y-4"
              >
                <div className="font-mono-tabular text-[10px] text-[#94A3B8] tracking-[0.12em]">
                  {t('compta.tab.bilan')}
                </div>

                {/* Native SVG Actif / Passif Comparative Distribution Chart */}
                {(() => {
                  const maxTot = Math.max(1, totalActif, totalPassif);
                  const actifSegs = [
                    { label: t('compta.fixedAssetsNet'), val: Math.max(0, comptaState.fixedAssetsNet), color: '#6366f1' },
                    { label: t('compta.inventoryVal'), val: Math.max(0, comptaState.inventoryVal), color: '#f59e0b' },
                    { label: t('compta.receivablesClients'), val: Math.max(0, comptaState.receivablesClients), color: '#38bdf8' },
                    { label: t('compta.cashBank'), val: Math.max(0, comptaState.cashBank), color: '#34d399' },
                  ];
                  const passifSegs = [
                    { label: t('compta.equity'), val: Math.max(0, capitauxPropres), color: '#10b981' },
                    { label: t('compta.financialDebt'), val: Math.max(0, comptaState.financialDebt), color: '#a855f7' },
                    { label: t('compta.payablesSuppliers'), val: Math.max(0, comptaState.payablesSuppliers), color: '#fb7185' },
                    { label: t('compta.taxSocialDebt'), val: Math.max(0, comptaState.taxSocialDebt), color: '#fbbf24' },
                  ];

                  const renderStackedBar = (segs: typeof actifSegs, y: number, title: string, totalVal: number) => {
                    let cursorX = 78;
                    const barTotalW = 392;
                    return (
                      <g>
                        <text x="6" y={y + 15} fill="#e4e4e7" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                          {title}
                        </text>
                        {segs.map((seg) => {
                          const w = Math.max(0, (seg.val / maxTot) * barTotalW);
                          const xPos = cursorX;
                          cursorX += w;
                          return w > 1 ? (
                            <rect
                              key={seg.label}
                              x={xPos}
                              y={y}
                              width={w}
                              height={22}
                              fill={seg.color}
                              fillOpacity={0.85}
                            />
                          ) : null;
                        })}
                        <text x="476" y={y + 15} fill="#a1a1aa" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                          {fmtMoney(totalVal, cur)}
                        </text>
                      </g>
                    );
                  };

                  return (
                    <div className="rounded-xl border border-white/[0.08] bg-[#121621]/72 p-3.5 space-y-2.5">
                      <div className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                        {t('compta.bilanChartTitle')}
                      </div>
                      <svg viewBox="0 0 560 72" className="w-full h-20" role="img" aria-label={t('compta.bilanChartTitle')}>
                        {renderStackedBar(actifSegs, 8, t('compta.actif'), totalActif)}
                        {renderStackedBar(passifSegs, 40, t('compta.passif'), totalPassif)}
                      </svg>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-zinc-400">
                        {[...actifSegs.slice(0, 2), actifSegs[3], passifSegs[0], passifSegs[1]].map((s) => (
                          <span key={s.label} className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                            <span>{s.label}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2 text-left">{t('compta.actif')}</th>
                      <th className="py-2 px-2 text-right">{cur}</th>
                      <th className="py-2 px-2 text-left">{t('compta.passif')}</th>
                      <th className="py-2 px-2 text-right">{cur}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    <tr>
                      <td className="py-2 px-2">{t('compta.fixedAssetsNet')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.fixedAssetsNet, cur)}</td>
                      <td className="py-2 px-2">{t('compta.equity')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(capitauxPropres, cur)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.inventoryVal')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.inventoryVal, cur)}</td>
                      <td className="py-2 px-2">{t('compta.financialDebt')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.financialDebt, cur)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.receivablesClients')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.receivablesClients, cur)}</td>
                      <td className="py-2 px-2">{t('compta.payablesSuppliers')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.payablesSuppliers, cur)}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.cashBank')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.cashBank, cur)}</td>
                      <td className="py-2 px-2">{t('compta.taxSocialDebt')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(comptaState.taxSocialDebt, cur)}</td>
                    </tr>
                    <tr className="bg-emerald-400/10 font-semibold text-emerald-400">
                      <td className="py-2.5 px-2">{t('compta.totalActif')}</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">{fmtMoney(totalActif, cur)}</td>
                      <td className="py-2.5 px-2">{t('compta.totalPassif')}</td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular">{fmtMoney(totalPassif, cur)}</td>
                    </tr>
                  </tbody>
                </table>

                <table className="w-full border-collapse mt-2 text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2 text-left">{t('compta.col.kpi')}</th>
                      <th className="py-2 px-2 text-right">{cur}</th>
                      <th className="py-2 px-2 text-left">{t('compta.col.status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    <tr>
                      <td className="py-2 px-2">{t('compta.frng')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(frng, cur)}</td>
                      <td className="py-2 px-2 text-zinc-300">
                        {frng >= 0 ? t('compta.diag.frngOk') : t('compta.diag.frngLow')}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-2">{t('compta.bfr')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(bfr, cur)}</td>
                      <td className="py-2 px-2 text-zinc-300">
                        {bfr > 0 ? t('compta.diag.bfrNeed') : t('compta.diag.bfrResource')}
                      </td>
                    </tr>
                    <tr className="bg-white/[0.03] font-semibold text-white">
                      <td className="py-2 px-2">{t('compta.netCash')}</td>
                      <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(tresoNette, cur)}</td>
                      <td className="py-2 px-2">
                        {tresoNette >= 0 ? t('compta.diag.cashOk') : t('compta.diag.cashTension')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* TAB 5: AMORT */}
          {activeTab === 'amort' && (
            <>
              <div className="bg-white/[0.02] border border-white/10 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-3">
                  {t('compta.amortScheduleTitle')}
                </h3>
                {textInput(t('compta.assetName'), 'assetName', t('compta.ph.assetName'))}
                <div className="grid grid-cols-2 gap-3">
                  {numInput(t('compta.assetValueHt'), 'assetValueHT')}
                  {numInput(t('compta.assetYears'), 'assetYears', '1', 1, 20)}
                </div>
                <div className="mb-2.5">
                  <label className="block font-mono-tabular text-[10px] uppercase tracking-[0.07em] text-[#94A3B8] mb-1">
                    {t('compta.assetMethod')}
                  </label>
                  <select
                    value={comptaState.assetMethod}
                    onChange={(e) =>
                      onUpdateField(
                        'assetMethod',
                        e.target.value as 'lineaire' | 'degressif'
                      )
                    }
                    className="w-full bg-black/55 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white font-mono-tabular outline-none focus:border-emerald-500/50"
                  >
                    <option value="lineaire">{t('compta.linear')}</option>
                    <option value="degressif">{t('compta.declining')}</option>
                  </select>
                </div>
              </div>

              <div
                id="compta-print-target"
                className="bg-[#0b0c10] border border-white/15 rounded-xl p-5"
              >
                <div className="font-mono-tabular text-[10px] text-[#94A3B8] tracking-[0.12em]">
                  {t('compta.amortScheduleTitle')}
                  {comptaState.assetName.trim() ? ` — ${comptaState.assetName.toUpperCase()}` : ''}
                </div>
                <table className="w-full border-collapse mt-3 text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2 text-left">{t('compta.yearCol')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.baseCol')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.annuityCol')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.cumulCol')}</th>
                      <th className="py-2 px-2 text-right">{t('compta.vncCol')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.08]">
                    {amortRows.map((row) => (
                      <tr key={row.year}>
                        <td className="py-2 px-2">
                          {t('compta.yearRow', { year: row.year })} ({2025 + row.year})
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(row.base, cur)}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(row.dotation, cur)}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(row.cumul, cur)}</td>
                        <td className="py-2 px-2 text-right font-mono-tabular">{fmtMoney(row.vnc, cur)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {/* WORKSHOP 2: EXPENSES & JURISPRUDENCE */}
          {activeTab === 'expenses' && (
            <ComptaExpensesTab
              key={`exp-${syncNonce}`}
              companyName={comptaState.companyName}
              defaultCurrency={comptaState.currency}
              defaultEmployee={comptaState.empName}
              privacyMode={privacyMode}
              onToast={onToast}
              onAuditEvent={refreshAuditTrail}
            />
          )}

          {/* WORKSHOP 5: QUANTITATIVE & ECONOMETRICS LAB */}
          {activeTab === 'quant' && (
            <EconometricsLabCard projectData={projectData || EMPTY_MAESTRO_PROJECT} />
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
