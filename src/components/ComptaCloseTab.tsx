import { useMemo, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  GitCompareArrows,
  Link2,
  Link2Off,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { LangCode } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { fmtMoney } from '../data/presets';
import { runSmartAI } from '../utils/aiProviderConfig';
import {
  isCloudAiBlockedByAirGap,
  restoreAnonymizedResponse,
  type ComptaPrivacyMode,
} from '../utils/comptaExpensesEngine';
import {
  anonymizeCloseGapForCloudAi,
  appendAuditTrailEvent,
  computeBenfordAnalysis,
  detectCloseAnomalies,
  exportFecEntriesCsv,
  loadCloseEntries,
  parseAccountingDocumentLocally,
  runAutoLettrage,
  SAMPLE_CLOSE_ENTRIES,
  saveCloseEntries,
  type AccountingEntry,
} from '../utils/comptaCloseEngine';
import { MaestroMozartIcon } from './MaestroIcons';

interface ComptaCloseTabProps {
  companyName: string;
  fiscalYear: string;
  currency: string;
  privacyMode: ComptaPrivacyMode;
  onEntriesUpdated?: (entries: AccountingEntry[]) => void;
  onAuditEvent?: () => void;
  onToast: (msg: string) => void;
}

export function ComptaCloseTab({
  companyName,
  fiscalYear,
  currency,
  privacyMode,
  onEntriesUpdated,
  onAuditEvent,
  onToast,
}: ComptaCloseTabProps) {
  const { t, lang } = useI18n();
  const [entries, setEntries] = useState<AccountingEntry[]>(() => loadCloseEntries());
  const [filterMode, setFilterMode] = useState<'unmatched' | 'matched' | 'all'>('unmatched');
  const [dragOver, setDragOver] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pairSourceId, setPairSourceId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [humanNote, setHumanNote] = useState('');

  // Mozart Zéro-Fuite state
  const [mozartLoading, setMozartLoading] = useState(false);
  const [mozartMaskedPreview, setMozartMaskedPreview] = useState<string | null>(null);
  const [mozartReply, setMozartReply] = useState<string | null>(null);
  const [mozartBlockedNotice, setMozartBlockedNotice] = useState(false);

  const commitEntries = (
    next: AccountingEntry[],
    auditAction?: { actor: string; action: string; detail: string }
  ) => {
    setEntries(next);
    saveCloseEntries(next);
    onEntriesUpdated?.(next);
    if (auditAction) {
      appendAuditTrailEvent(auditAction);
      onAuditEvent?.();
    }
  };

  const anomalies = useMemo(
    () => detectCloseAnomalies(entries, fiscalYear, lang as LangCode),
    [entries, fiscalYear, lang]
  );

  const benford = useMemo(() => computeBenfordAnalysis(entries), [entries]);

  const stats = useMemo(() => {
    const total = entries.length;
    const matched = entries.filter(
      (e) => e.status === 'matched' || e.status === 'exception_approved'
    ).length;
    const unmatched = total - matched;
    const matchRate = total > 0 ? Math.round((matched / total) * 100) : 0;
    const unmatchedVolume = entries
      .filter((e) => e.status === 'unmatched')
      .reduce((acc, e) => acc + e.amount, 0);
    return { total, matched, unmatched, matchRate, unmatchedVolume };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (filterMode === 'all') return entries;
    if (filterMode === 'matched') {
      return entries.filter(
        (e) => e.status === 'matched' || e.status === 'exception_approved'
      );
    }
    return entries.filter((e) => e.status === 'unmatched');
  }, [entries, filterMode]);

  const selectedEntry = useMemo(
    () => entries.find((e) => e.id === selectedId) || filteredEntries[0] || null,
    [entries, selectedId, filteredEntries]
  );

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setImporting(true);
    let added = 0;
    let updated = [...entries];

    try {
      for (const file of Array.from(fileList)) {
        const parsed = await parseAccountingDocumentLocally(file);
        if (parsed.length > 0) {
          updated = [...parsed, ...updated];
          added += parsed.length;
        }
      }
      if (added > 0) {
        const reconciled = runAutoLettrage(updated);
        commitEntries(reconciled, {
          actor: t('comptaClose.actorLocal'),
          action: t('comptaClose.auditImport'),
          detail: `${added} ${t('comptaClose.entriesImportedSuffix')}`,
        });
        onToast(t('comptaClose.importDone', { count: added }));
      } else {
        onToast(t('comptaClose.importEmpty'));
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : t('compta.readError'));
    } finally {
      setImporting(false);
    }
  }

  function handleRunLettrage() {
    const next = runAutoLettrage(entries);
    commitEntries(next, {
      actor: t('comptaClose.actorLocal'),
      action: t('comptaClose.auditReconcile'),
      detail: `${next.filter((e) => e.status === 'matched').length}/${next.length}`,
    });
    onToast(t('comptaClose.reconcileDone'));
  }

  function handleManualPair(secondId: string) {
    if (!pairSourceId || pairSourceId === secondId) {
      setPairSourceId(secondId);
      return;
    }
    const a = entries.find((e) => e.id === pairSourceId);
    const b = entries.find((e) => e.id === secondId);
    if (!a || !b) {
      setPairSourceId(null);
      return;
    }
    const code = `M${String(Math.floor(10 + Math.random() * 89))}`;
    const next = entries.map((e) => {
      if (e.id === a.id) {
        return {
          ...e,
          status: 'matched' as const,
          lettrageCode: code,
          matchScore: 100,
          matchedWithId: b.id,
        };
      }
      if (e.id === b.id) {
        return {
          ...e,
          status: 'matched' as const,
          lettrageCode: code,
          matchScore: 100,
          matchedWithId: a.id,
        };
      }
      return e;
    });
    setPairSourceId(null);
    commitEntries(next, {
      actor: t('comptaClose.actorHuman'),
      action: `${t('comptaClose.auditManualPair')} (${code})`,
      detail: `${a.pieceRef} ↔ ${b.pieceRef}`,
    });
    onToast(t('comptaClose.manualPairDone', { code }));
  }

  function handleUnlink(entry: AccountingEntry) {
    const next = entries.map((e) => {
      if (e.id === entry.id || e.id === entry.matchedWithId) {
        return {
          ...e,
          status: 'unmatched' as const,
          lettrageCode: undefined,
          matchScore: undefined,
          matchedWithId: undefined,
        };
      }
      return e;
    });
    commitEntries(next, {
      actor: t('comptaClose.actorHuman'),
      action: t('comptaClose.auditUnlink'),
      detail: entry.pieceRef,
    });
  }

  function handleApproveException(entry: AccountingEntry) {
    const note = humanNote.trim() || t('comptaClose.defaultExceptionNote');
    const next = entries.map((e) =>
      e.id === entry.id
        ? { ...e, status: 'exception_approved' as const, humanNote: note }
        : e
    );
    setHumanNote('');
    commitEntries(next, {
      actor: t('comptaClose.actorHuman'),
      action: t('comptaClose.auditException'),
      detail: `${entry.pieceRef} — ${note}`,
    });
    onToast(t('comptaClose.exceptionSaved'));
  }

  function handleResetSample() {
    const next = runAutoLettrage(SAMPLE_CLOSE_ENTRIES);
    setPairSourceId(null);
    commitEntries(next, {
      actor: t('comptaClose.actorHuman'),
      action: t('comptaClose.auditReset'),
      detail: `${next.length} ${t('comptaClose.entriesCountLabel')}`,
    });
    onToast(t('comptaClose.sampleRestored'));
  }

  async function handleAskMozartOnGap(entry: AccountingEntry) {
    setMozartBlockedNotice(false);
    setMozartReply(null);

    if (isCloudAiBlockedByAirGap(privacyMode)) {
      const { maskedPayload } = anonymizeCloseGapForCloudAi(entry, companyName);
      setMozartMaskedPreview(maskedPayload);
      setMozartBlockedNotice(true);
      return;
    }

    const { maskedPayload, tokenMap } = anonymizeCloseGapForCloudAi(
      entry,
      companyName
    );
    setMozartMaskedPreview(
      privacyMode === 'pii_anonymized' ? maskedPayload : null
    );
    setMozartLoading(true);

    try {
      const langName = lang === 'en' ? 'English' : lang === 'zh' ? 'Chinese' : 'French';
      const prompt = `Analyze this accounting close gap / entry in ${langName}. Never decide automatically; propose verification steps and likely PCG account treatment in 3 short bullet points (no emojis):\n${maskedPayload}`;
      const res = await runSmartAI(
        prompt,
        'You are Mozart, senior financial controller advisor. Concise, zero emojis.',
        { lang: lang as LangCode, source: 'copilot', temperature: 0.25, maxTokens: 320 }
      );
      const restored =
        privacyMode === 'pii_anonymized'
          ? restoreAnonymizedResponse(res.text, tokenMap)
          : res.text;
      setMozartReply(restored.trim());
      appendAuditTrailEvent({
        actor: 'Mozart PII',
        action: t('comptaClose.auditMozart'),
        detail: `${entry.pieceRef} (${privacyMode})`,
      });
      onAuditEvent?.();
    } finally {
      setMozartLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* KPI STRIP CONTINUOUS CLOSE */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
            {t('comptaClose.kpiMatchRate')}
          </div>
          <div
            className={`text-2xl font-bold font-mono-tabular tabular-nums mt-1 ${
              stats.total > 0 && stats.matchRate >= 80
                ? 'text-emerald-300'
                : 'text-[#E2E8F0]'
            }`}
          >
            {stats.matchRate}%
          </div>
          <div className="text-[11px] text-[#94A3B8] font-mono-tabular tabular-nums mt-0.5">
            {stats.matched}/{stats.total} {t('comptaClose.matchedLabel')}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
            {t('comptaClose.kpiUnmatched')}
          </div>
          <div
            className={`text-2xl font-bold font-mono-tabular tabular-nums mt-1 ${
              stats.unmatched > 0 ? 'text-amber-300' : 'text-[#E2E8F0]'
            }`}
          >
            {stats.unmatched}
          </div>
          <div className="text-[11px] text-[#94A3B8] font-mono-tabular tabular-nums mt-0.5">
            {fmtMoney(stats.unmatchedVolume, currency)}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
            {t('comptaClose.kpiAnomalies')}
          </div>
          <div
            className={`text-2xl font-bold font-mono-tabular tabular-nums mt-1 ${
              anomalies.length > 0
                ? 'text-rose-300'
                : stats.total > 0
                  ? 'text-emerald-300'
                  : 'text-[#E2E8F0]'
            }`}
          >
            {anomalies.length}
          </div>
          <div className="text-[11px] text-[#94A3B8] mt-0.5">
            {t('comptaClose.deterministicLabel')}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
            {t('comptaClose.kpiBenford')}
          </div>
          <div
            className={`text-2xl font-bold font-mono-tabular tabular-nums mt-1 ${
              benford.sampleSize === 0
                ? 'text-[#E2E8F0]'
                : benford.riskLevel === 'anomaly'
                  ? 'text-rose-300'
                  : benford.riskLevel === 'watch'
                    ? 'text-amber-300'
                    : 'text-emerald-300'
            }`}
          >
            {benford.mad.toFixed(3)}
          </div>
          <div className="text-[11px] text-[#94A3B8] font-mono-tabular tabular-nums mt-0.5">
            MAD (n={benford.sampleSize})
          </div>
        </div>
      </div>

      {/* DROPZONE UNIVERSELLE FEC / CSV / XLSX / JSON / PDF */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch">
        <label
          onDragOver={(e: DragEvent<HTMLLabelElement>) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e: DragEvent<HTMLLabelElement>) => {
            e.preventDefault();
            setDragOver(false);
            void handleFiles(e.dataTransfer.files);
          }}
          className={`flex-1 rounded-xl border border-dashed p-4 flex items-center justify-between gap-4 cursor-pointer transition ${
            dragOver
              ? 'border-emerald-500/60 bg-emerald-500/10'
              : 'border-white/15 bg-white/[0.02] hover:border-white/30'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Upload className="w-5 h-5 text-[#94A3B8] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#E2E8F0]">
                {importing ? t('comptaClose.importing') : t('comptaClose.dropTitle')}
              </div>
              <div className="text-[11px] text-[#94A3B8] mt-0.5">
                {t('comptaClose.dropSub')}
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-lg bg-white/[0.06] border border-white/15 px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-white/[0.10]">
            {t('comptaClose.selectFilesBtn')}
          </span>
          <input
            type="file"
            multiple
            accept=".fec,.csv,.txt,.tsv,.xlsx,.xls,.json,.pdf"
            className="hidden"
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>

        <div className="flex flex-wrap lg:flex-col gap-2 shrink-0 justify-center">
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={handleRunLettrage}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
              entries.length > 0
                ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                : 'bg-white/[0.04] border border-white/10 text-zinc-500 cursor-not-allowed'
            }`}
          >
            <GitCompareArrows className="w-3.5 h-3.5" />
            <span>{t('comptaClose.runLettrageBtn')}</span>
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                exportFecEntriesCsv(entries, fiscalYear);
                onToast(t('comptaClose.fecExported'));
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer"
            >
              <Download className="w-3 h-3 text-[#94A3B8]" />
              <span>{t('comptaClose.exportFecBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleResetSample}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t('comptaClose.resetSampleBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* COLONNE GAUCHE : FILE DE LETTRAGE | COLONNE DROITE : ANOMALIES + BENFORD + MOZART */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.25fr_1fr] gap-5">
        {/* FILE DES ÉCRITURES & LETTRAGE */}
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
            <div className="text-xs font-semibold text-white">
              {t('comptaClose.reconciliationTitle')}
            </div>
            <div className="inline-flex rounded-lg border border-white/10 bg-[#0A0C12] p-0.5 gap-1">
              {(
                [
                  ['unmatched', `${t('comptaClose.filterUnmatched')} (${stats.unmatched})`],
                  ['matched', `${t('comptaClose.filterMatched')} (${stats.matched})`],
                  ['all', `${t('comptaClose.filterAll')} (${stats.total})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilterMode(id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition border ${
                    filterMode === id
                      ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300'
                      : 'border-transparent text-[#94A3B8] hover:text-[#E2E8F0]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {pairSourceId && (
            <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-200">
              <span>{t('comptaClose.pairingPrompt')}</span>
              <button
                type="button"
                onClick={() => setPairSourceId(null)}
                className="text-[11px] text-zinc-300 hover:text-white underline cursor-pointer"
              >
                {t('crud.cancel')}
              </button>
            </div>
          )}

          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {entries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 bg-[#0A0C12]/40 p-8 text-center space-y-3">
                <Upload className="w-5 h-5 text-[#94A3B8] mx-auto" />
                <div className="text-xs font-semibold text-[#E2E8F0]">
                  {t('comptaClose.emptyWelcomeTitle')}
                </div>
                <p className="text-[11px] text-[#94A3B8] max-w-md mx-auto leading-relaxed">
                  {t('comptaClose.emptyWelcomeSub')}
                </p>
                <button
                  type="button"
                  onClick={handleResetSample}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-[#94A3B8] hover:text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t('compta.loadSampleBtn')}</span>
                </button>
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/10 p-6 text-center text-xs text-zinc-400">
                {t('comptaClose.noEntriesInFilter')}
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const isSel = selectedEntry?.id === entry.id;
                const isPairSrc = pairSourceId === entry.id;
                return (
                  <div
                    key={entry.id}
                    onClick={() => setSelectedId(entry.id)}
                    className={`rounded-xl border p-3 transition cursor-pointer ${
                      isPairSrc
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : isSel
                          ? 'border-white/25 bg-white/[0.05]'
                          : 'border-white/10 bg-[#0A0C12]/60 hover:border-white/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono-tabular text-zinc-400">
                            {entry.entryDate}
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="font-mono-tabular text-[#E2E8F0] font-semibold">
                            {entry.journalCode} / {entry.accountNum}
                          </span>
                          <span className="text-zinc-600">·</span>
                          <span className="uppercase text-[10px] tracking-wider text-zinc-400">
                            {entry.source}
                          </span>
                          {entry.lettrageCode && (
                            <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/35 text-emerald-300">
                              {entry.lettrageCode} · {entry.matchScore}%
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-white mt-1 truncate">
                          {entry.party} — <span className="font-normal text-zinc-300">{entry.label}</span>
                        </div>
                        {entry.humanNote && (
                          <div className="text-[11px] text-[#94A3B8] mt-1">
                            {entry.humanNote}
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0 space-y-1.5">
                        <div className="text-xs font-bold font-mono-tabular tabular-nums text-white">
                          {fmtMoney(entry.amount, currency)}
                        </div>
                        <div className="flex items-center justify-end gap-1">
                          {entry.status === 'matched' ? (
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                handleUnlink(entry);
                              }}
                              title={t('comptaClose.unlinkBtn')}
                              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] border border-white/10 bg-white/[0.04] text-[#94A3B8] hover:text-rose-300 cursor-pointer"
                            >
                              <Link2Off className="w-3 h-3" />
                              <span>{t('comptaClose.unlinkBtn')}</span>
                            </button>
                          ) : entry.status === 'unmatched' ? (
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                handleManualPair(entry.id);
                              }}
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] border cursor-pointer ${
                                pairSourceId && pairSourceId !== entry.id
                                  ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-300'
                                  : 'border-white/10 bg-white/[0.04] text-[#94A3B8] hover:text-[#E2E8F0]'
                              }`}
                            >
                              <Link2 className="w-3 h-3" />
                              <span>
                                {pairSourceId && pairSourceId !== entry.id
                                  ? t('comptaClose.pairHereBtn')
                                  : t('comptaClose.pairBtn')}
                              </span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{t('comptaClose.exceptionBadge')}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* COLONNE DROITE : ANOMALIES DÉTERMINISTES + BENFORD + INSPECTEUR MOZART */}
        <div className="space-y-4">
          {/* DÉTECTION D'ANOMALIES DÉTERMINISTE */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#94A3B8]" />
                <span>{t('comptaClose.anomaliesTitle')}</span>
              </span>
              <span className="font-mono-tabular tabular-nums text-[11px] text-zinc-400">
                {anomalies.length}
              </span>
            </div>

            {entries.length === 0 ? (
              <div className="text-xs text-zinc-500 py-2">
                {t('comptaClose.anomaliesWaiting')}
              </div>
            ) : anomalies.length === 0 ? (
              <div className="text-xs text-emerald-300 flex items-center gap-1.5 py-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('comptaClose.noAnomalies')}</span>
              </div>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {anomalies.map((an) => (
                  <div
                    key={an.id}
                    className={`rounded-lg border p-2.5 text-xs ${
                      an.severity === 'high'
                        ? 'border-rose-400/35 bg-rose-500/10'
                        : an.severity === 'medium'
                          ? 'border-amber-400/35 bg-amber-500/10'
                          : 'border-white/15 bg-white/[0.03]'
                    }`}
                  >
                    <div className="font-semibold text-white">{an.title}</div>
                    <div className="text-[11px] text-zinc-300 mt-0.5">{an.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* AUDIT STATISTIQUE : LOI DE BENFORD */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-[#94A3B8]" />
                <span>{t('comptaClose.benfordTitle')}</span>
              </span>
              <span
                className={`text-[10px] font-mono-tabular px-2 py-0.5 rounded border ${
                  benford.sampleSize === 0
                    ? 'border-white/10 bg-white/[0.04] text-[#94A3B8]'
                    : benford.riskLevel === 'anomaly'
                      ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                      : benford.riskLevel === 'watch'
                        ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                        : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                }`}
              >
                {benford.sampleSize === 0
                  ? 'n = 0'
                  : benford.riskLevel === 'anomaly'
                    ? t('comptaClose.benfordRiskHigh')
                    : benford.riskLevel === 'watch'
                      ? t('comptaClose.benfordRiskWatch')
                      : t('comptaClose.benfordRiskOk')}
              </span>
            </div>

            <div className="space-y-1.5">
              {benford.digits.map((d) => {
                const barWidth = Math.min(100, d.observedPct * 2.2);
                const expPos = Math.min(98, d.expectedPct * 2.2);
                const flagged = benford.sampleSize > 0 && Math.abs(d.diffPct) >= 8;
                return (
                  <div key={d.digit} className="flex items-center gap-2 text-[11px]">
                    <span className="w-4 font-mono-tabular tabular-nums text-zinc-400 font-semibold">
                      {d.digit}
                    </span>
                    <div className="flex-1 h-2.5 rounded bg-white/[0.05] relative overflow-hidden">
                      <div
                        className={`h-full rounded transition-all ${
                          flagged
                            ? 'bg-amber-400/80'
                            : benford.sampleSize > 0
                              ? 'bg-emerald-500/60'
                              : 'bg-white/10'
                        }`}
                        style={{ width: `${barWidth}%` }}
                      />
                      <div
                        title={`${t('comptaClose.benfordExpected')} ${d.expectedPct}%`}
                        className="absolute top-0 bottom-0 w-0.5 bg-white/60"
                        style={{ left: `${expPos}%` }}
                      />
                    </div>
                    <span className="w-24 text-right font-mono-tabular tabular-nums text-zinc-400">
                      {d.observedPct.toFixed(1)}% / {d.expectedPct.toFixed(1)}%
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] text-zinc-500">{t('comptaClose.benfordLegend')}</p>
          </div>

          {/* DÉCISION HUMAINE & ANALYSE MOZART ZÉRO-FUITE SUR L'ÉCART SÉLECTIONNÉ */}
          {selectedEntry && (
            <div className="rounded-xl border border-white/15 bg-[#0A0C12]/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[#94A3B8]">
                    {t('comptaClose.selectedEntryTitle')}
                  </div>
                  <div className="text-xs font-semibold text-white truncate">
                    {selectedEntry.pieceRef} · {selectedEntry.party}
                  </div>
                </div>
                <span className="font-mono-tabular tabular-nums text-xs font-bold text-[#E2E8F0]">
                  {fmtMoney(selectedEntry.amount, currency)}
                </span>
              </div>

              {selectedEntry.status === 'unmatched' && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={humanNote}
                    onChange={(e) => setHumanNote(e.target.value)}
                    placeholder={t('comptaClose.exceptionNotePh')}
                    className="flex-1 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => handleApproveException(selectedEntry)}
                    className="rounded-lg bg-emerald-500/12 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer shrink-0"
                  >
                    {t('comptaClose.approveExceptionBtn')}
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={mozartLoading}
                onClick={() => void handleAskMozartOnGap(selectedEntry)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer"
              >
                <MaestroMozartIcon size={14} className="text-[#94A3B8]" />
                <span>
                  {mozartLoading
                    ? t('comptaExp.mozartAnalyzing')
                    : t('comptaClose.askMozartBtn')}
                </span>
              </button>

              {mozartBlockedNotice && (
                <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 p-3 space-y-1.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-200">
                    <Lock className="w-3.5 h-3.5" />
                    <span>{t('comptaExp.airgapBlockedTitle')}</span>
                  </div>
                  <p className="text-[11px] text-zinc-300">
                    {t('comptaExp.airgapBlockedDesc')}
                  </p>
                </div>
              )}

              {mozartMaskedPreview && (
                <div className="rounded-lg border border-sky-400/30 bg-sky-500/10 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular uppercase text-sky-200 font-semibold">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{t('comptaExp.piiPreviewTitle')}</span>
                  </div>
                  <pre className="text-[11px] text-sky-100 whitespace-pre-wrap font-mono-tabular m-0">
                    {mozartMaskedPreview}
                  </pre>
                </div>
              )}

              {mozartReply && (
                <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular uppercase text-emerald-200 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t('comptaExp.aiRestoredTitle')}</span>
                  </div>
                  <div className="text-xs text-zinc-100 whitespace-pre-wrap leading-relaxed">
                    {mozartReply}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
