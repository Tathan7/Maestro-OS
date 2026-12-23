import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { fmtMoney } from '../data/presets';
import { runSmartAI } from '../utils/aiProviderConfig';
import {
  anonymizeExpenseForCloudAi,
  buildStandardizedExpenseName,
  COST_CENTERS,
  DEFAULT_EXPENSE_RULES,
  evaluateExpenseCompliance,
  EXPENSE_CATEGORIES,
  exportExpensesToCsv,
  isCloudAiBlockedByAirGap,
  loadExpenseItems,
  loadExpensePrecedents,
  loadExpenseRules,
  parseReceiptOrBankFileLocally,
  restoreAnonymizedResponse,
  SAMPLE_DEMO_EXPENSES,
  saveExpenseItems,
  saveExpensePrecedents,
  saveExpenseRules,
  type ComptaPrivacyMode,
  type ExpenseCategory,
  type ExpensePrecedent,
  type ExpenseReceiptItem,
  type ExpenseRule,
  type ExpenseStatus,
} from '../utils/comptaExpensesEngine';
import { appendAuditTrailEvent } from '../utils/comptaCloseEngine';

interface ComptaExpensesTabProps {
  companyName: string;
  defaultCurrency: string;
  defaultEmployee: string;
  privacyMode: ComptaPrivacyMode;
  onToast: (msg: string) => void;
  onAuditEvent?: () => void;
}

export function ComptaExpensesTab({
  companyName,
  defaultCurrency,
  defaultEmployee,
  privacyMode,
  onToast,
  onAuditEvent,
}: ComptaExpensesTabProps) {
  const { t, lang } = useI18n();

  const [items, setItems] = useState<ExpenseReceiptItem[]>(() => loadExpenseItems());
  const [rules, setRules] = useState<ExpenseRule[]>(() => loadExpenseRules());
  const [precedents, setPrecedents] = useState<ExpensePrecedent[]>(() =>
    loadExpensePrecedents()
  );

  const [selectedId, setSelectedId] = useState<string>(
    () => loadExpenseItems()[0]?.id || ''
  );
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [filterCostCenter, setFilterCostCenter] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  const [isDragging, setIsDragging] = useState(false);
  const [ocrProgressLabel, setOcrProgressLabel] = useState<string | null>(null);
  const [showRulesDrawer, setShowRulesDrawer] = useState(false);
  const [rememberPrecedent, setRememberPrecedent] = useState(false);

  // Mozart case advisor state (strictly human-reviewed, never auto-approves)
  const [aiLoading, setAiLoading] = useState(false);
  const [aiBlockedWarning, setAiBlockedWarning] = useState(false);
  const [maskedPreview, setMaskedPreview] = useState<string>('');
  const [aiRestoredOutput, setAiRestoredOutput] = useState<string>('');
  const [aiEngineUsed, setAiEngineUsed] = useState<string>('');

  // Persist locally
  useEffect(() => {
    saveExpenseItems(items);
  }, [items]);

  useEffect(() => {
    saveExpenseRules(rules);
  }, [rules]);

  useEffect(() => {
    saveExpensePrecedents(precedents);
  }, [precedents]);

  // Clear AI preview when switching selected item or privacy mode
  useEffect(() => {
    setAiBlockedWarning(false);
    setMaskedPreview('');
    setAiRestoredOutput('');
    setAiEngineUsed('');
    setRememberPrecedent(false);
  }, [selectedId, privacyMode]);

  const monthOptions = useMemo(() => {
    const set = new Set(items.map((i) => i.monthFolder).filter(Boolean));
    return Array.from(set).sort().reverse();
  }, [items]);

  const costCenterOptions = useMemo(() => {
    const set = new Set([...COST_CENTERS, ...items.map((i) => i.costCenter).filter(Boolean)]);
    return Array.from(set);
  }, [items]);

  const evaluations = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateExpenseCompliance>>();
    for (const item of items) {
      map.set(item.id, evaluateExpenseCompliance(item, items, rules, precedents, lang));
    }
    return map;
  }, [items, rules, precedents, lang]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filterMonth !== 'all' && item.monthFolder !== filterMonth) return false;
      if (filterCostCenter !== 'all' && item.costCenter !== filterCostCenter) return false;
      if (filterStatus !== 'all' && item.status !== filterStatus) return false;
      return true;
    });
  }, [items, filterMonth, filterCostCenter, filterStatus]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) || filteredItems[0] || null,
    [items, filteredItems, selectedId]
  );

  const selectedEval = selectedItem ? evaluations.get(selectedItem.id) || null : null;

  const kpis = useMemo(() => {
    let totalTTC = 0;
    let recoverableVAT = 0;
    let pendingCount = 0;

    for (const item of filteredItems) {
      totalTTC += item.amountTTC;
      const ev = evaluations.get(item.id);
      if (ev?.vatRecoverable) {
        recoverableVAT += item.vatAmount;
      }
      if (
        item.status === 'to_verify' ||
        item.status === 'needs_receipt' ||
        ev?.compliance === 'exception_needed' ||
        ev?.compliance === 'duplicate'
      ) {
        pendingCount += 1;
      }
    }
    return {
      count: filteredItems.length,
      pendingCount,
      totalTTC,
      recoverableVAT,
    };
  }, [filteredItems, evaluations]);

  async function processUploadedFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0) return;
    const imported: ExpenseReceiptItem[] = [];
    for (const file of list) {
      try {
        const parsed = await parseReceiptOrBankFileLocally(file, {
          defaultCurrency,
          defaultEmployee,
          onProgress: (label) => setOcrProgressLabel(label),
        });
        imported.push(...parsed);
      } catch {
        // Skip broken file safely without losing existing batch
      }
    }
    setOcrProgressLabel(null);
    if (imported.length > 0) {
      setItems((prev) => [...imported, ...prev]);
      setSelectedId(imported[0].id);
      onToast(t('comptaExp.importDone', { count: imported.length }));
    }
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) {
      void processUploadedFiles(e.target.files);
      e.target.value = '';
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void processUploadedFiles(e.dataTransfer.files);
    }
  }

  function updateItem(id: string, patch: Partial<ExpenseReceiptItem>) {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const next = { ...it, ...patch };
        if (patch.date && /^\d{4}-\d{2}/.test(patch.date)) {
          next.monthFolder = patch.date.slice(0, 7);
        }
        return next;
      })
    );
  }

  function handleAutoRename(item: ExpenseReceiptItem) {
    const standardized = buildStandardizedExpenseName({
      date: item.date,
      vendor: item.vendor,
      category: item.category,
      amountTTC: item.amountTTC,
      currency: item.currency,
    });
    updateItem(item.id, { standardizedFileName: standardized });
    onToast(t('comptaExp.autoRenamedToast', { name: standardized }));
  }

  function handleHumanDecision(item: ExpenseReceiptItem, status: ExpenseStatus) {
    if (status === 'exception' && !item.humanDecisionNote.trim()) {
      onToast(t('comptaExp.noteRequiredForException'));
      return;
    }

    updateItem(item.id, { status });
    const statusLabel = t(`comptaExp.status.${status}`);
    appendAuditTrailEvent({
      actor: t('comptaClose.actorHuman'),
      action: statusLabel,
      detail: `${item.vendor} (${item.amountTTC.toFixed(2)}${item.currency})${item.humanDecisionNote.trim() ? ` — ${item.humanDecisionNote.trim()}` : ''}`,
    });

    if (rememberPrecedent && (status === 'exception' || status === 'approved')) {
      const rationaleText =
        item.humanDecisionNote.trim() ||
        `${item.category} · ${item.vendor} (${item.amountTTC.toFixed(2)}${item.currency})`;
      const precedent: ExpensePrecedent = {
        id: `prec_${Date.now()}`,
        vendorPattern: item.vendor.trim(),
        category: item.category,
        maxExceptionTTC: Math.ceil(item.amountTTC * 1.15),
        rationale: rationaleText,
        createdAt: new Date().toISOString(),
      };
      setPrecedents((prev) => [precedent, ...prev]);
      appendAuditTrailEvent({
        actor: t('comptaClose.actorHuman'),
        action: t('comptaExp.precedentBadge'),
        detail: `${item.vendor} (${item.category}) — ${rationaleText}`,
      });
      setRememberPrecedent(false);
      onAuditEvent?.();
      onToast(t('comptaExp.precedentSaved', { vendor: item.vendor }));
    } else {
      onAuditEvent?.();
      onToast(
        t('comptaExp.decisionSaved', {
          status: statusLabel,
        })
      );
    }
  }

  function handleAddManual() {
    const today = new Date().toISOString().slice(0, 10);
    const id = `exp_man_${Date.now()}`;
    const vendorName = t('comptaExp.defaultVendor');
    const newItem: ExpenseReceiptItem = {
      id,
      originalFileName: 'saisie_manuelle.pdf',
      standardizedFileName: buildStandardizedExpenseName({
        date: today,
        vendor: vendorName,
        category: 'Repas',
        amountTTC: 0,
        currency: defaultCurrency,
      }),
      monthFolder: today.slice(0, 7),
      costCenter: 'Commercial',
      date: today,
      vendor: vendorName,
      category: 'Repas',
      amountHT: 0,
      vatAmount: 0,
      amountTTC: 0,
      vatRate: 20,
      currency: defaultCurrency,
      hasReceiptFile: false,
      extractedSource: 'manual',
      rawExtractedSnippet: '',
      status: 'to_verify',
      humanDecisionNote: '',
      employeeName: defaultEmployee,
      ibanOrRef: `MAN-${Date.now().toString().slice(-4)}`,
      createdAt: new Date().toISOString(),
    };
    setItems((prev) => [newItem, ...prev]);
    setSelectedId(id);
  }

  function handleDeleteItem(id: string) {
    setItems((prev) => {
      const next = prev.filter((x) => x.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id || '');
      }
      return next;
    });
  }

  function handleAddRule() {
    const newRule: ExpenseRule = {
      id: `rule_${Date.now()}`,
      label: t('comptaExp.defaultRuleLabel'),
      category: 'Autre',
      maxAmountTTC: 100,
      requireReceiptAbove: 15,
      vatRecoverable: true,
      softFlexible: true,
    };
    setRules((prev) => [...prev, newRule]);
  }

  async function handleAnalyzeCaseWithMozart(item: ExpenseReceiptItem) {
    const ev = evaluations.get(item.id);
    if (!ev) return;

    if (isCloudAiBlockedByAirGap(privacyMode)) {
      setAiBlockedWarning(true);
      setMaskedPreview('');
      setAiRestoredOutput('');
      return;
    }

    setAiBlockedWarning(false);
    const { maskedPayload, tokenMap } = anonymizeExpenseForCloudAi(
      item,
      companyName,
      ev
    );

    if (privacyMode === 'pii_anonymized') {
      setMaskedPreview(maskedPayload);
    } else {
      setMaskedPreview('');
    }

    setAiLoading(true);
    setAiRestoredOutput('');
    try {
      const systemPrompt =
        lang === 'en'
          ? 'You are a meticulous senior chartered accountant assistant. You NEVER approve or reject an expense yourself; you briefly summarize accounting risks, VAT recoverability, missing proof, and recommend clear options for the human accountant to decide. Keep all bracketed privacy tokens unchanged.'
          : lang === 'zh'
            ? '你是一位严谨的资深注册会计师助理。你绝不能替人类直接批准或驳回单据；请简明指出规则差异、进项税可抵扣性、凭证缺失风险及给会计师的裁决建议。请保持方括号脱敏标记不变。'
            : 'Tu es un assistant expert-comptable rigoureux. Tu ne valides et ne rejettes JAMAIS une dépense automatiquement : tu résumes en 4 points maximum les écarts, la récupérabilité de TVA, les risques fiscaux et les options de décision pour que l’humain tranche. Conserve strictement tous les jetons entre crochets tels quels.';

      const userPrompt =
        lang === 'en'
          ? `Prepare a human decision brief for this anonymized expense:\n\n${maskedPayload}`
          : lang === 'zh'
            ? `请为以下已脱敏的报销单据准备人工裁决简报：\n\n${maskedPayload}`
            : `Prépare une note synthétique d'aide à la décision humaine pour cette pièce anonymisée :\n\n${maskedPayload}`;

      const res = await runSmartAI(userPrompt, systemPrompt, {
        lang,
        source: 'copilot',
        temperature: 0.2,
      });

      const restored = restoreAnonymizedResponse(res.text, tokenMap);
      setAiRestoredOutput(restored);
      setAiEngineUsed(`${res.providerLabel} · ${res.model}`);
      appendAuditTrailEvent({
        actor: privacyMode === 'pii_anonymized' ? t('comptaClose.actorMozartPii') : t('comptaClose.actorLocal'),
        action: t('comptaExp.mozartTitle'),
        detail: `${item.standardizedFileName} (${res.providerLabel})`,
      });
      onAuditEvent?.();
    } catch {
      // Deterministic local fallback brief if local LLM is unreachable
      const fallback =
        ev.reasons.length > 0
          ? ev.reasons.join('\n• ')
          : t('comptaExp.compCompliant');
      setAiRestoredOutput(`• ${fallback}`);
      setAiEngineUsed(t('comptaClose.localEngineLabel'));
    } finally {
      setAiLoading(false);
    }
  }

  function complianceBadge(compliance: 'compliant' | 'exception_needed' | 'duplicate') {
    if (compliance === 'compliant') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-500/10 border border-emerald-400/30 text-emerald-300">
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>{t('comptaExp.compCompliant')}</span>
        </span>
      );
    }
    if (compliance === 'duplicate') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-rose-500/15 border border-rose-400/35 text-rose-300">
          <Copy className="w-3 h-3 shrink-0" />
          <span>{t('comptaExp.compDuplicate')}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-amber-500/15 border border-amber-400/35 text-amber-300">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{t('comptaExp.compException')}</span>
      </span>
    );
  }

  function statusPill(status: ExpenseStatus) {
    const styleMap: Record<ExpenseStatus, string> = {
      to_verify: 'bg-white/[0.06] border-white/15 text-zinc-200',
      approved: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300',
      exception: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
      needs_receipt: 'bg-sky-500/15 border-sky-400/35 text-sky-300',
      rejected: 'bg-rose-500/15 border-rose-400/35 text-rose-300',
    };
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono-tabular border ${styleMap[status]}`}
      >
        {t(`comptaExp.status.${status}`)}
      </span>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI summary + action toolbar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[var(--surface-canvas)] border border-[var(--surface-border)] rounded-xl p-3.5">
          <div className="font-mono-tabular text-[10px] uppercase tracking-[0.08em] text-[var(--text-secondary)]">
            {t('comptaExp.kpiTotal')}
          </div>
          <div className="font-mono-tabular text-xl font-bold text-[var(--text-primary)] mt-1 tabular-nums">
            {kpis.count}
          </div>
        </div>
        <div className="bg-[var(--surface-canvas)] border border-[var(--surface-border)] rounded-xl p-3.5">
          <div className="font-mono-tabular text-[10px] uppercase tracking-[0.08em] text-[var(--text-secondary)]">
            {t('comptaExp.kpiPending')}
          </div>
          <div
            className={`font-mono-tabular text-xl font-bold mt-1 tabular-nums ${
              kpis.pendingCount > 0 ? 'text-amber-300' : 'text-[var(--text-primary)]'
            }`}
          >
            {kpis.pendingCount}
          </div>
        </div>
        <div className="bg-[var(--surface-canvas)] border border-[var(--surface-border)] rounded-xl p-3.5">
          <div className="font-mono-tabular text-[10px] uppercase tracking-[0.08em] text-[var(--text-secondary)]">
            {t('comptaExp.kpiTtc')}
          </div>
          <div className="font-mono-tabular text-xl font-bold text-[var(--text-primary)] mt-1 tabular-nums">
            {fmtMoney(kpis.totalTTC, defaultCurrency)}
          </div>
        </div>
        <div className="bg-[var(--surface-canvas)] border border-[var(--surface-border)] rounded-xl p-3.5">
          <div className="font-mono-tabular text-[10px] uppercase tracking-[0.08em] text-[var(--text-secondary)]">
            {t('comptaExp.kpiVatRec')}
          </div>
          <div
            className={`font-mono-tabular text-xl font-bold mt-1 tabular-nums ${
              kpis.recoverableVAT > 0 ? 'text-emerald-300' : 'text-[var(--text-primary)]'
            }`}
          >
            {fmtMoney(kpis.recoverableVAT, defaultCurrency)}
          </div>
        </div>
      </div>

      {/* Dropzone & Toolbar */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-4 items-stretch">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-4 transition-colors flex flex-col sm:flex-row items-center justify-between gap-4 ${
            isDragging
              ? 'border-emerald-500/60 bg-emerald-500/10'
              : 'border-white/15 bg-white/[0.02] hover:border-white/30'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/10 text-[#94A3B8] shrink-0">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-[#E2E8F0]">
                {t('comptaExp.dropTitle')}
              </div>
              <p className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed">
                {ocrProgressLabel
                  ? t('comptaExp.ocrRunning', { label: ocrProgressLabel })
                  : t('comptaExp.dropSub')}
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-[#E2E8F0] bg-white/[0.06] border border-white/15 hover:bg-white/[0.12] cursor-pointer shrink-0">
            <Upload className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>{t('comptaExp.dropBtn')}</span>
            <input
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,.webp,.csv,.xlsx,.xls"
              onChange={handleFileInput}
              className="hidden"
            />
          </label>
        </div>

        {/* Actions: Export CSV, Soft Rules Drawer, Manual, Reset */}
        <div className="bg-white/[0.02] border border-white/10 rounded-xl p-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              exportExpensesToCsv(filteredItems, rules, precedents, lang);
              onToast(t('comptaExp.exportCsvToast'));
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#E2E8F0] bg-white/[0.04] border border-white/10 hover:bg-white/[0.08] cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>{t('comptaExp.exportCsvBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRulesDrawer((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
              showRulesDrawer
                ? 'bg-white/10 border-white/25 text-white'
                : 'bg-white/[0.04] border-white/10 text-[#E2E8F0] hover:bg-white/[0.08]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>{t('comptaExp.rulesBtn', { count: rules.length })}</span>
          </button>

          <button
            type="button"
            onClick={handleAddManual}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs text-[#E2E8F0] border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>{t('comptaExp.addManualBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setItems(SAMPLE_DEMO_EXPENSES);
              setRules(DEFAULT_EXPENSE_RULES);
              setSelectedId(SAMPLE_DEMO_EXPENSES[0].id);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs text-[#94A3B8] border border-white/10 bg-white/[0.04] hover:text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('comptaExp.resetDemoBtn')}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Soft Rules & Precedents Drawer */}
      {showRulesDrawer && (
        <div className="bg-[#0A0C12]/80 border border-white/15 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-white uppercase tracking-wider font-mono-tabular">
              {t('comptaExp.rulesTitle')}
            </h4>
            <button
              type="button"
              onClick={handleAddRule}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-300 border border-emerald-400/35 bg-emerald-400/10 hover:bg-emerald-400/20 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('comptaExp.addRuleBtn')}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[10px] font-mono-tabular uppercase text-zinc-400">
                  <th className="py-2 px-2 text-left">{t('comptaExp.ruleLabel')}</th>
                  <th className="py-2 px-2 text-left">{t('comptaExp.ruleCategory')}</th>
                  <th className="py-2 px-2 text-right">{t('comptaExp.ruleMaxTtc')}</th>
                  <th className="py-2 px-2 text-right">{t('comptaExp.ruleReceiptAbove')}</th>
                  <th className="py-2 px-2 text-center">{t('comptaExp.ruleVatRec')}</th>
                  <th className="py-2 px-2 text-center">{t('comptaExp.ruleSoft')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        value={rule.label}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id ? { ...r, label: e.target.value } : r
                            )
                          )
                        }
                        className="w-full bg-[#0F131C] border border-white/10 rounded px-2 py-1 text-xs text-white outline-none focus:border-emerald-400"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <select
                        value={rule.category}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id
                                ? {
                                    ...r,
                                    category: e.target.value as ExpenseCategory | 'all',
                                  }
                                : r
                            )
                          )
                        }
                        className="bg-[#0F131C] border border-white/10 rounded px-2 py-1 text-xs text-white outline-none"
                      >
                        <option value="all">{t('comptaExp.filterAll')}</option>
                        {EXPENSE_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        value={rule.maxAmountTTC}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id
                                ? { ...r, maxAmountTTC: parseFloat(e.target.value) || 0 }
                                : r
                            )
                          )
                        }
                        className="w-20 text-right font-mono-tabular bg-[#0F131C] border border-white/10 rounded px-2 py-1 text-xs text-white outline-none"
                      />
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        value={rule.requireReceiptAbove}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id
                                ? {
                                    ...r,
                                    requireReceiptAbove: parseFloat(e.target.value) || 0,
                                  }
                                : r
                            )
                          )
                        }
                        className="w-20 text-right font-mono-tabular bg-[#0F131C] border border-white/10 rounded px-2 py-1 text-xs text-white outline-none"
                      />
                    </td>
                    <td className="py-2 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={rule.vatRecoverable}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id
                                ? { ...r, vatRecoverable: e.target.checked }
                                : r
                            )
                          )
                        }
                        className="accent-emerald-400 cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={rule.softFlexible}
                        onChange={(e) =>
                          setRules((prev) =>
                            prev.map((r) =>
                              r.id === rule.id
                                ? { ...r, softFlexible: e.target.checked }
                                : r
                            )
                          )
                        }
                        className="accent-amber-400 cursor-pointer"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Saved precedents list */}
          <div className="pt-2 border-t border-white/10">
            <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-zinc-400 mb-2">
              {t('comptaExp.precedentsListTitle', { count: precedents.length })}
            </div>
            {precedents.length === 0 ? (
              <p className="text-xs text-zinc-500">{t('comptaExp.noPrecedents')}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {precedents.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-200"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      <strong>{p.vendorPattern}</strong> ({p.category}, {p.maxExceptionTTC}
                      {defaultCurrency}) · {p.createdAt.slice(0, 10)} — {p.rationale}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPrecedents((prev) => prev.filter((x) => x.id !== p.id))
                      }
                      className="text-amber-300/70 hover:text-white cursor-pointer ml-1"
                      aria-label={t('comptaExp.clearPrecedent')}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Filters bar */}
      <div className="flex flex-wrap items-center gap-3 bg-white/[0.02] border border-white/[0.08] rounded-xl px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
          <span className="text-zinc-400">{t('comptaExp.filterMonth')}:</span>
          <select
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            className="bg-[#0A0C12] border border-white/15 rounded-lg px-2 py-1 text-xs text-white font-mono-tabular outline-none"
          >
            <option value="all">{t('comptaExp.filterAll')}</option>
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-zinc-400">{t('comptaExp.filterCostCenter')}:</span>
          <select
            value={filterCostCenter}
            onChange={(e) => setFilterCostCenter(e.target.value)}
            className="bg-[#0A0C12] border border-white/15 rounded-lg px-2 py-1 text-xs text-white outline-none"
          >
            <option value="all">{t('comptaExp.filterAll')}</option>
            {costCenterOptions.map((cc) => (
              <option key={cc} value={cc}>
                {cc}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-zinc-400">{t('comptaExp.filterStatus')}:</span>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="bg-[#0A0C12] border border-white/15 rounded-lg px-2 py-1 text-xs text-white outline-none"
          >
            <option value="all">{t('comptaExp.filterAll')}</option>
            {(['to_verify', 'exception', 'approved', 'needs_receipt', 'rejected'] as ExpenseStatus[]).map(
              (st) => (
                <option key={st} value={st}>
                  {t(`comptaExp.status.${st}`)}
                </option>
              )
            )}
          </select>
        </div>
      </div>

      {/* Main 2-column Human-in-the-loop Review Split */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.35fr] gap-5 items-start">
        {/* Left: Review Queue */}
        <div className="bg-white/[0.02] border border-white/10 rounded-xl p-4 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              {t('comptaExp.queueTitle')}
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">{t('comptaExp.queueSub')}</p>
          </div>

          {filteredItems.length === 0 ? (
            <div className="p-7 text-center space-y-3 border border-dashed border-white/10 bg-[#0A0C12]/40 rounded-xl">
              <Upload className="w-5 h-5 text-[#94A3B8] mx-auto" />
              <div className="text-xs font-semibold text-[#E2E8F0]">
                {t('comptaExp.emptyQueue')}
              </div>
              <p className="text-[11px] text-[#94A3B8] max-w-sm mx-auto leading-relaxed">
                {t('comptaExp.emptyWelcomeSub')}
              </p>
              <button
                type="button"
                onClick={handleAddManual}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-[#E2E8F0] border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#94A3B8]" />
                <span>{t('comptaExp.addManualBtn')}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredItems.map((item) => {
                const ev = evaluations.get(item.id);
                const active = selectedItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/[0.06] border-white/25'
                        : 'bg-[#0A0C12]/65 border-white/[0.08] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {item.vendor}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono-tabular mt-0.5 truncate">
                          {item.date} · {item.category} · {item.costCenter}
                        </div>
                      </div>
                      <div className="font-mono-tabular text-sm font-bold text-white shrink-0 tabular-nums">
                        {fmtMoney(item.amountTTC, item.currency)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                      {statusPill(item.status)}
                      {ev && complianceBadge(ev.compliance)}
                      {ev?.matchedPrecedent && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-sky-500/10 border border-sky-400/25 text-sky-300">
                          <BookmarkCheck className="w-3 h-3" />
                          <span>{t('comptaExp.precedentBadge')}</span>
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-zinc-500">
                      <span className="truncate">{item.standardizedFileName}</span>
                      <span className="shrink-0 uppercase">
                        {t(`comptaExp.source.${item.extractedSource}`)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Inspector, Auto-Rename, Human Decision & Zero-Leak Mozart Copilot */}
        <div className="bg-[#0b0c10] border border-white/15 rounded-xl p-5 space-y-4">
          {!selectedItem ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              {t('comptaExp.selectItemPrompt')}
            </div>
          ) : (
            <>
              {/* Header & Standardized Rename */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#94A3B8]">
                    {t('comptaExp.inspectorTitle')}
                  </div>
                  <div className="text-base font-bold text-white mt-0.5">
                    {selectedItem.vendor} ·{' '}
                    <span className="font-mono-tabular tabular-nums">
                      {fmtMoney(selectedItem.amountTTC, selectedItem.currency)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {statusPill(selectedItem.status)}
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(selectedItem.id)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 border border-white/10 cursor-pointer"
                    title={t('comptaExp.deleteItem')}
                    aria-label={t('comptaExp.deleteItem')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Standardized file naming bar */}
              <div className="bg-white/[0.03] border border-white/10 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-zinc-400">
                    {t('comptaExp.stdNameLabel')}
                  </div>
                  <div className="font-mono-tabular text-xs text-[#E2E8F0] truncate mt-0.5">
                    {selectedItem.monthFolder}/{selectedItem.standardizedFileName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleAutoRename(selectedItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#E2E8F0] bg-white/[0.04] border border-white/15 hover:bg-white/[0.10] cursor-pointer shrink-0"
                >
                  <Wand2 className="w-3.5 h-3.5 text-[#94A3B8]" />
                  <span>{t('comptaExp.autoRenameBtn')}</span>
                </button>
              </div>

              {/* Editable Accounting Fields */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldDate')}
                  </label>
                  <input
                    type="date"
                    value={selectedItem.date}
                    onChange={(e) => updateItem(selectedItem.id, { date: e.target.value })}
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono-tabular outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldVendor')}
                  </label>
                  <input
                    type="text"
                    value={selectedItem.vendor}
                    onChange={(e) => updateItem(selectedItem.id, { vendor: e.target.value })}
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldCategory')}
                  </label>
                  <select
                    value={selectedItem.category}
                    onChange={(e) =>
                      updateItem(selectedItem.id, {
                        category: e.target.value as ExpenseCategory,
                      })
                    }
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldCostCenter')}
                  </label>
                  <select
                    value={selectedItem.costCenter}
                    onChange={(e) =>
                      updateItem(selectedItem.id, { costCenter: e.target.value })
                    }
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none"
                  >
                    {costCenterOptions.map((cc) => (
                      <option key={cc} value={cc}>
                        {cc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldEmployee')}
                  </label>
                  <input
                    type="text"
                    value={selectedItem.employeeName}
                    onChange={(e) =>
                      updateItem(selectedItem.id, { employeeName: e.target.value })
                    }
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldRef')}
                  </label>
                  <input
                    type="text"
                    value={selectedItem.ibanOrRef}
                    onChange={(e) =>
                      updateItem(selectedItem.id, { ibanOrRef: e.target.value })
                    }
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono-tabular outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldHt')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={selectedItem.amountHT}
                    onChange={(e) => {
                      const ht = parseFloat(e.target.value) || 0;
                      const vat = Math.round(ht * (selectedItem.vatRate / 100) * 100) / 100;
                      updateItem(selectedItem.id, {
                        amountHT: ht,
                        vatAmount: vat,
                        amountTTC: Math.round((ht + vat) * 100) / 100,
                      });
                    }}
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono-tabular outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldVat')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={selectedItem.vatAmount}
                    onChange={(e) => {
                      const vat = parseFloat(e.target.value) || 0;
                      updateItem(selectedItem.id, {
                        vatAmount: vat,
                        amountTTC: Math.round((selectedItem.amountHT + vat) * 100) / 100,
                      });
                    }}
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono-tabular outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase text-zinc-400 mb-1">
                    {t('comptaExp.fieldTtc')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={selectedItem.amountTTC}
                    onChange={(e) => {
                      const ttc = parseFloat(e.target.value) || 0;
                      const rate = selectedItem.vatRate || 0;
                      const ht = Math.round((ttc / (1 + rate / 100)) * 100) / 100;
                      const vat = Math.round((ttc - ht) * 100) / 100;
                      updateItem(selectedItem.id, {
                        amountTTC: ttc,
                        amountHT: ht,
                        vatAmount: vat,
                      });
                    }}
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono-tabular outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedItem.hasReceiptFile}
                  onChange={(e) =>
                    updateItem(selectedItem.id, { hasReceiptFile: e.target.checked })
                  }
                  className="accent-emerald-400 cursor-pointer"
                />
                <span>{t('comptaExp.fieldReceiptOk')}</span>
              </label>

              {/* Local OCR / Document snippet */}
              {selectedItem.rawExtractedSnippet && (
                <div className="bg-white/[0.02] border border-white/[0.08] rounded-xl p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular uppercase tracking-wider text-zinc-400 mb-1">
                    <FileText className="w-3 h-3" />
                    <span>{t('comptaExp.snippetTitle')}</span>
                  </div>
                  <p className="text-[11px] text-zinc-300 font-mono-tabular leading-relaxed break-words">
                    {selectedItem.rawExtractedSnippet}
                  </p>
                </div>
              )}

              {/* Automated Rule Check + Precedent Suggestion */}
              {selectedEval && (
                <div className="bg-white/[0.03] border border-white/10 rounded-xl p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-mono-tabular uppercase tracking-wider text-zinc-300">
                      {t('comptaExp.checksTitle')}
                    </span>
                    {complianceBadge(selectedEval.compliance)}
                  </div>

                  {selectedEval.reasons.length > 0 && (
                    <ul className="space-y-1 text-xs text-amber-200/95">
                      {selectedEval.reasons.map((r, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {selectedEval.matchedPrecedent && (
                    <div className="mt-2 p-2.5 rounded-lg bg-sky-500/10 border border-sky-400/30 text-xs text-sky-200">
                      <div className="font-semibold flex items-center gap-1.5">
                        <BookmarkCheck className="w-3.5 h-3.5" />
                        <span>{t('comptaExp.precedentMatchTitle')}</span>
                      </div>
                      <p className="text-[11px] text-sky-200/95 mt-1 leading-relaxed">
                        {t('comptaExp.precedentMatchedBanner', {
                          date: selectedEval.matchedPrecedent.createdAt.slice(0, 10),
                          rationale: selectedEval.matchedPrecedent.rationale,
                        })}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Human Judgment & Decision Actions */}
              <div className="bg-white/[0.03] border border-white/15 rounded-xl p-4 space-y-3">
                <div>
                  <label className="block font-mono-tabular text-[10px] uppercase tracking-wider text-zinc-300 mb-1">
                    {t('comptaExp.humanNoteLabel')}
                  </label>
                  <textarea
                    rows={2}
                    value={selectedItem.humanDecisionNote}
                    onChange={(e) =>
                      updateItem(selectedItem.id, {
                        humanDecisionNote: e.target.value,
                      })
                    }
                    placeholder={t('comptaExp.humanNotePh')}
                    className="w-full bg-[#0A0C12] border border-white/15 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-400 resize-none"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberPrecedent}
                    onChange={(e) => setRememberPrecedent(e.target.checked)}
                    className="accent-amber-400 cursor-pointer"
                  />
                  <span>{t('comptaExp.rememberPrecedent')}</span>
                </label>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleHumanDecision(selectedItem, 'approved')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-zinc-950 bg-emerald-400 hover:bg-emerald-300 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{t('comptaExp.btnApprove')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleHumanDecision(selectedItem, 'exception')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-amber-200 bg-amber-500/15 border border-amber-400/40 hover:bg-amber-500/25 cursor-pointer"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5" />
                    <span>{t('comptaExp.btnApproveException')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleHumanDecision(selectedItem, 'needs_receipt')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-sky-200 bg-sky-500/15 border border-sky-400/35 hover:bg-sky-500/25 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{t('comptaExp.btnNeedReceipt')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleHumanDecision(selectedItem, 'rejected')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-200 bg-rose-500/15 border border-rose-400/35 hover:bg-rose-500/25 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{t('comptaExp.btnReject')}</span>
                  </button>
                </div>
              </div>

              {/* Privacy-Guarded Mozart Advisor */}
              <div className="bg-[#0A0C12]/80 border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    {privacyMode === 'local_airgap' ? (
                      <Lock className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5 text-sky-300" />
                    )}
                    <span>{t('comptaExp.mozartTitle')}</span>
                  </div>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void handleAnalyzeCaseWithMozart(selectedItem)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-white/[0.08] border border-white/20 hover:bg-white/[0.15] disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
                    <span>
                      {aiLoading
                        ? t('comptaExp.mozartAnalyzing')
                        : t('comptaExp.mozartAnalyzeBtn')}
                    </span>
                  </button>
                </div>

                {aiBlockedWarning && (
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-400/35 text-xs text-emerald-200 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>{t('comptaExp.airgapBlockedTitle')}</span>
                    </div>
                    <p className="text-[11px] text-emerald-200/90 leading-relaxed">
                      {t('comptaExp.airgapBlockedDesc')}
                    </p>
                  </div>
                )}

                {maskedPreview && (
                  <div className="p-3 rounded-lg bg-sky-500/10 border border-sky-400/30 space-y-1.5">
                    <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-sky-300">
                      {t('comptaExp.piiPreviewTitle')}
                    </div>
                    <pre className="text-[11px] font-mono-tabular text-sky-100 whitespace-pre-wrap break-words">
                      {maskedPreview}
                    </pre>
                  </div>
                )}

                {aiRestoredOutput && (
                  <div className="p-3 rounded-lg bg-white/[0.04] border border-white/15 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-tabular uppercase tracking-wider text-emerald-300">
                      <span>{t('comptaExp.aiRestoredTitle')}</span>
                      {aiEngineUsed && <span className="text-zinc-400">{aiEngineUsed}</span>}
                    </div>
                    <div className="text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed">
                      {aiRestoredOutput}
                    </div>
                    <div className="text-[10px] text-zinc-400 italic pt-1 border-t border-white/10">
                      {t('comptaExp.aiDisclaimer')}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
