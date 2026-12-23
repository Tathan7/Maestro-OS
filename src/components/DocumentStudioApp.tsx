import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  Layers,
  Loader2,
  Presentation,
  Printer,
  Share2,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import type {
  ComptaState,
  DocConfig,
  DocTheme,
  LangCode,
  ProjectData,
} from '../types/maestro';
import {
  DEFAULT_COMPTA_STATE,
  DEFAULT_DOC_CONFIG,
  EMPTY_MAESTRO_PROJECT,
  cloneProject,
  fmtMoney,
} from '../data/presets';
import { useI18n } from '../i18n/translations';
import {
  getLocalizedNodeDescription,
  getLocalizedNodeFile,
  getLocalizedNodeSource,
  getLocalizedNodeTitle,
} from '../utils/nodeLocalization';
import { extractTextFromAnyFile } from '../utils/fileExtractor';
import { computeProjectEconometricSummary } from '../utils/econometricsEngine';
import { generateMaestroPptx } from '../utils/pptxGenerator';

const FORMAT_OPTIONS = [
  { id: 'Rapport Exécutif', key: 'doc.format.report' },
  { id: 'Note de Synthèse', key: 'doc.format.brief' },
  { id: 'Deck Stratégique', key: 'doc.format.deck' },
  { id: 'Plaquette Annuelle', key: 'doc.format.annual' },
  { id: 'Mémo Conseil', key: 'doc.format.memo' },
];

const TONE_OPTIONS = [
  { id: 'Institutionnel', key: 'doc.tone.institutional' },
  { id: 'Synthétique', key: 'doc.tone.synthetic' },
  { id: 'Académique', key: 'doc.tone.academic' },
  { id: 'Exécutif', key: 'doc.tone.executive' },
];

const THEMES: Array<{
  id: DocTheme;
  labelKey: string;
  swatchBg: string;
  swatchText: string;
}> = [
  {
    id: 'paper',
    labelKey: 'doc.theme.paper',
    swatchBg: 'bg-[#FBF9F5]',
    swatchText: 'text-zinc-900',
  },
  {
    id: 'gallery',
    labelKey: 'doc.theme.gallery',
    swatchBg: 'bg-white',
    swatchText: 'text-zinc-900',
  },
  {
    id: 'astral',
    labelKey: 'doc.theme.astral',
    swatchBg: 'bg-[#09090d]',
    swatchText: 'text-zinc-100',
  },
];

const SECTION_OPTIONS: Array<{
  key: keyof DocConfig['sections'];
  labelKey: string;
  descKey: string;
}> = [
  {
    key: 'execSummary',
    labelKey: 'doc.opt.execSummary.label',
    descKey: 'doc.opt.execSummary.desc',
  },
  {
    key: 'financials',
    labelKey: 'doc.opt.financials.label',
    descKey: 'doc.opt.financials.desc',
  },
  {
    key: 'dataAudit',
    labelKey: 'doc.opt.dataAudit.label',
    descKey: 'doc.opt.dataAudit.desc',
  },
  {
    key: 'econometrics',
    labelKey: 'doc.opt.econometrics.label',
    descKey: 'doc.opt.econometrics.desc',
  },
  {
    key: 'risks',
    labelKey: 'doc.opt.risks.label',
    descKey: 'doc.opt.risks.desc',
  },
];

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function mergeDocConfig(partial?: Partial<DocConfig> | null): DocConfig {
  return {
    ...DEFAULT_DOC_CONFIG,
    ...(partial || {}),
    sections: {
      ...DEFAULT_DOC_CONFIG.sections,
      ...(partial?.sections || {}),
    },
    customNotes: {
      ...DEFAULT_DOC_CONFIG.customNotes,
      ...(partial?.customNotes || {}),
    },
  };
}

export function DocumentStudioApp() {
  const { lang, setLang, t } = useI18n();
  const [linkId, setLinkId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('id');
  });
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(new URLSearchParams(window.location.search).get('id'))
  );
  const [loadNotice, setLoadNotice] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [savingLink, setSavingLink] = useState(false);
  const [exportingPptx, setExportingPptx] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [projectData, setProjectData] = useState<ProjectData>(() =>
    cloneProject(EMPTY_MAESTRO_PROJECT)
  );
  const [comptaState, setComptaState] =
    useState<ComptaState>(DEFAULT_COMPTA_STATE);
  const [docConfig, setDocConfig] = useState<DocConfig>(() =>
    mergeDocConfig()
  );

  function showToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  }

  useEffect(() => {
    document.title = `${t('doc.title')} — ${t('doc.badge')}`;
  }, [lang, t]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');

    if (id) {
      let cancelled = false;
      setLoading(true);
      fetch(`/api/studio-links/${encodeURIComponent(id)}`)
        .then(async (resp) => {
          if (!resp.ok) {
            const err = (await resp.json().catch(() => ({}))) as {
              error?: string;
            };
            throw new Error(err.error || t('doc.loadErr'));
          }
          return resp.json() as Promise<{
            id: string;
            updatedAt: string;
            projectData: ProjectData;
            comptaState: ComptaState;
            docConfig?: Partial<DocConfig>;
          }>;
        })
        .then((snapshot) => {
          if (cancelled) return;
          if (snapshot.projectData) setProjectData(snapshot.projectData);
          if (snapshot.comptaState) setComptaState(snapshot.comptaState);
          if (snapshot.docConfig) {
            setDocConfig(mergeDocConfig(snapshot.docConfig));
          }
          setLinkId(snapshot.id);
          setLastSyncedAt(snapshot.updatedAt);
          setLoadNotice(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          const message =
            err instanceof Error ? err.message : t('doc.loadErr');
          setLoadNotice(
            `${message} — ${t('doc.autonomousInit')}`
          );
          try {
            const cached = localStorage.getItem('maestro_studio_snapshot');
            if (cached) {
              const parsed = JSON.parse(cached) as {
                projectData?: ProjectData;
                comptaState?: ComptaState;
                docConfig?: Partial<DocConfig>;
              };
              if (parsed.projectData) setProjectData(parsed.projectData);
              if (parsed.comptaState) setComptaState(parsed.comptaState);
              if (parsed.docConfig) setDocConfig(mergeDocConfig(parsed.docConfig));
            }
          } catch {
            // Ignore corrupt localStorage
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    try {
      const cached =
        localStorage.getItem('maestro_studio_snapshot') ||
        localStorage.getItem('maestro_autosave_v1');
      if (cached) {
        const parsed = JSON.parse(cached) as {
          projectData?: ProjectData;
          comptaState?: ComptaState;
          docConfig?: Partial<DocConfig>;
          updatedAt?: string;
          savedAt?: string;
        };
        if (parsed.projectData) setProjectData(parsed.projectData);
        if (parsed.comptaState) setComptaState(parsed.comptaState);
        if (parsed.docConfig) setDocConfig(mergeDocConfig(parsed.docConfig));
        if (parsed.updatedAt || parsed.savedAt) {
          setLastSyncedAt(parsed.updatedAt || parsed.savedAt || null);
        }
      }
    } catch {
      // Ignore corrupt cache
    }
  }, []);

  const kpis = useMemo(() => {
    const total = projectData.poles.reduce(
      (acc, p) => acc + p.subSpheres.length,
      0
    );
    const verified = projectData.poles.reduce(
      (acc, p) =>
        acc + p.subSpheres.filter((s) => s.status === 'verified').length,
      0
    );
    const warnings = projectData.poles.reduce(
      (acc, p) =>
        acc + p.subSpheres.filter((s) => s.status === 'warning').length,
      0
    );

    const caTotal = comptaState.salesGoods + comptaState.salesServices;
    const va = caTotal - comptaState.costGoods - comptaState.externalCharges;
    const ebe = va - comptaState.taxesDuties - comptaState.payrollTotal;
    const rcai = ebe - comptaState.depreciation + comptaState.financialNet;
    const netResult =
      rcai > 0 ? rcai * (1 - comptaState.corpTaxRate / 100) : rcai;
    const capitauxPropres =
      comptaState.shareCapital + comptaState.reservesRetained + netResult;
    const frng =
      capitauxPropres + comptaState.financialDebt - comptaState.fixedAssetsNet;
    const bfr =
      comptaState.inventoryVal +
      comptaState.receivablesClients -
      (comptaState.payablesSuppliers + comptaState.taxSocialDebt);

    return {
      total,
      verified,
      warnings,
      pct: total ? Math.round((verified / total) * 100) : 0,
      caTotal,
      va,
      ebe,
      netResult,
      frng,
      bfr,
      tresoNette: frng - bfr,
    };
  }, [projectData, comptaState]);

  const econSummary = useMemo(
    () => computeProjectEconometricSummary(projectData),
    [projectData]
  );

  const effectiveTitle =
    docConfig.customTitle.trim() || getLocalizedNodeTitle(projectData, lang);
  const dateLocale = lang === 'en' ? 'en-US' : lang === 'zh' ? 'zh-CN' : 'fr-FR';
  const dateStr = new Date().toLocaleDateString(dateLocale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const formatLabel = (() => {
    const match = FORMAT_OPTIONS.find((f) => f.id === docConfig.format);
    return match ? t(match.key) : docConfig.format;
  })();

  const toneLabel = (() => {
    const match = TONE_OPTIONS.find((tn) => tn.id === docConfig.tone);
    return match ? t(match.key) : docConfig.tone;
  })();

  const activeThemeClasses =
    docConfig.theme === 'paper'
      ? {
          page: 'bg-[#FBF9F5] text-[#171717] border-[#E5E0D5]',
          muted: 'text-stone-500',
          border: 'border-[#E5E0D5]',
          card: 'bg-[#F4F0E8]/70 border-[#E5E0D5]',
          heading: 'text-[#171717]',
          accent: 'text-emerald-700',
        }
      : docConfig.theme === 'gallery'
        ? {
            page: 'bg-white text-zinc-900 border-zinc-200',
            muted: 'text-zinc-500',
            border: 'border-zinc-200',
            card: 'bg-zinc-50 border-zinc-200',
            heading: 'text-zinc-950',
            accent: 'text-emerald-700',
          }
        : {
            page: 'bg-[#09090d] text-zinc-100 border-white/15',
            muted: 'text-zinc-400',
            border: 'border-white/12',
            card: 'bg-white/[0.03] border-white/12',
            heading: 'text-white',
            accent: 'text-emerald-400',
          };

  const visibleSectionsList = SECTION_OPTIONS.filter(
    (opt) =>
      docConfig.sections[opt.key] &&
      (opt.key !== 'financials' || projectData.isComptaMode)
  );

  async function handleSaveShareLink() {
    setSavingLink(true);
    try {
      const resp = await fetch('/api/studio-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectData,
          comptaState,
          docConfig,
          existingId: linkId || undefined,
        }),
      });
      if (!resp.ok) {
        throw new Error(t('doc.saveLinkErr'));
      }
      const data = (await resp.json()) as {
        id: string;
        path: string;
        updatedAt: string;
      };
      setLinkId(data.id);
      setLastSyncedAt(data.updatedAt);
      window.history.replaceState(null, '', data.path);
      try {
        localStorage.setItem(
          'maestro_studio_snapshot',
          JSON.stringify({
            projectData,
            comptaState,
            docConfig,
            updatedAt: data.updatedAt,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
      const fullUrl = `${window.location.origin}${data.path}`;
      await navigator.clipboard?.writeText(fullUrl).catch(() => undefined);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
      showToast(t('doc.toastLinkSaved'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('doc.loadErr');
      showToast(msg);
    } finally {
      setSavingLink(false);
    }
  }

  async function handleCopyCurrentUrl() {
    const url = linkId
      ? `${window.location.origin}/studio-document?id=${linkId}`
      : window.location.href;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
    showToast(t('doc.toastLinkCopied'));
  }

  async function handleImportSourceFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    showToast(t('doc.toastExtracting', { name: file.name }));
    try {
      const text = await extractTextFromAnyFile(file);
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      setProjectData((prev) => {
        const next = cloneProject(prev);
        let annexPole = next.poles.find((p) => p.id === 'annexes_studio');
        if (!annexPole) {
          annexPole = {
            id: 'annexes_studio',
            name: `${String(next.poles.length + 1).padStart(2, '0')}. ${t('doc.title')}`,
            role: t('doc.panelDesc'),
            subSpheres: [],
          };
          next.poles.push(annexPole);
        }
        annexPole.subSpheres.push({
          id: `ext_${Date.now()}`,
          name: file.name.replace(/\.[^.]+$/, ''),
          keywords: ['document', 'studio'],
          source: t('doc.title'),
          url: '',
          status: text.trim().length >= 15 ? 'verified' : 'warning',
          file: file.name,
          rawContent: text,
          audit: {
            passed: text.trim().length >= 15,
            rows: Math.max(1, lines.length),
            chars: text.length,
            issues:
              text.trim().length < 15
                ? ['< 15 chars']
                : [],
          },
        });
        return next;
      });
      showToast(t('doc.toastPieceAdded', { name: file.name }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('doc.loadErr');
      showToast(msg);
    } finally {
      e.target.value = '';
    }
  }

  function buildDefaultExecText() {
    if (lang === 'en') {
      return `This ${formatLabel.toLowerCase()} in an ${toneLabel.toLowerCase()} tone consolidates ${kpis.verified} verified deliverables out of ${kpis.total} components (${kpis.pct}% maturity) across ${projectData.poles.length} pole(s).`;
    }
    if (lang === 'zh') {
      return `本《${formatLabel}》采用${toneLabel}风格，汇总了 ${projectData.poles.length} 个模块中共 ${kpis.total} 项组件的 ${kpis.verified} 项已核验交付物（成熟度 ${kpis.pct}%）。`;
    }
    return `Ce document (${formatLabel.toLowerCase()}) rédigé dans un registre ${toneLabel.toLowerCase()} consolide ${kpis.verified} livrables validés sur ${kpis.total} composants (${kpis.pct}% de maturité) répartis sur ${projectData.poles.length} pôle(s).`;
  }

  function buildDefaultMethText() {
    if (lang === 'en') {
      return `Modular pole-based architecture spanning ${projectData.poles.length} interconnected workstreams with automated multi-format extraction (.pdf, .docx, .pages, .xlsx, .csv) and completeness verification.`;
    }
    if (lang === 'zh') {
      return `基于 ${projectData.poles.length} 个互联模块的分层架构，支持多格式文档 (.pdf, .docx, .pages, .xlsx, .csv) 自动抽取与一致性校验。`;
    }
    return `L'ensemble du dossier est structuré en ${projectData.poles.length} pôles interdépendants. Les documents (.pdf, .docx, .pages, .csv) font l'objet d'une extraction textuelle automatisée et d'une vérification de cohérence.`;
  }

  function buildDefaultRisksText() {
    if (lang === 'en') {
      return `Automated audit: ${kpis.warnings} active warning(s) across ${kpis.total} items. Flagged deliverables undergo structured review prior to final sign-off.`;
    }
    if (lang === 'zh') {
      return `自动审计共发现 ${kpis.warnings} 项预警（总计 ${kpis.total} 项交付物），所有标注项在最终签署前均需完成复核确认。`;
    }
    return `Audit automatisé : ${kpis.warnings} alerte(s) active(s) sur ${kpis.total} pièces. Les indicateurs financiers sont calculés dynamiquement selon le Plan Comptable Général à partir des écritures et paramètres saisis.`;
  }

  function buildMarkdown(): string {
    let md = `# ${effectiveTitle}\n`;
    if (docConfig.subtitle) md += `> ${docConfig.subtitle}\n`;
    const issuer = projectData.isComptaMode
      ? docConfig.author || comptaState.companyName
      : docConfig.author || t('doc.defaultIssuer');
    md += `**${t('doc.sec2')}:** ${formatLabel} · **${t('doc.registerPrefix')}:** ${toneLabel} · **${t('doc.issuerLabel')}** ${issuer} · **Date:** ${dateStr}\n\n`;

    if (docConfig.includeToc && visibleSectionsList.length > 0) {
      md += `## ${t('doc.tocTitle')}\n`;
      visibleSectionsList.forEach((sec) => {
        md += `- ${t(sec.labelKey)}\n`;
      });
      md += `\n`;
    }

    if (docConfig.sections.execSummary) {
      md += `## ${t('doc.opt.execSummary.label')}\n`;
      md += `${docConfig.customNotes.execNote.trim() || buildDefaultExecText()}\n\n`;
    }

    if (projectData.isComptaMode && docConfig.sections.financials) {
      md += `## ${t('doc.opt.financials.label')} (${comptaState.companyName} — ${comptaState.fiscalYear})\n`;
      md += `- ${t('compta.caTotal')} : ${fmtMoney(kpis.caTotal, comptaState.currency)}\n`;
      md += `- ${t('compta.va')} : ${fmtMoney(kpis.va, comptaState.currency)}\n`;
      md += `- ${t('compta.ebe')} : ${fmtMoney(kpis.ebe, comptaState.currency)}\n`;
      md += `- ${t('compta.netResult')} : ${fmtMoney(kpis.netResult, comptaState.currency)}\n`;
      md += `- ${t('compta.frng')} : ${fmtMoney(kpis.frng, comptaState.currency)} · ${t('compta.bfr')} : ${fmtMoney(kpis.bfr, comptaState.currency)} · ${t('compta.netCash')} : ${fmtMoney(kpis.tresoNette, comptaState.currency)}\n\n`;
    }

    if (docConfig.sections.dataAudit) {
      md += `## ${t('doc.opt.dataAudit.label')}\n`;
      projectData.poles.forEach((p) => {
        md += `### ${getLocalizedNodeTitle(p, lang)}\n`;
        p.subSpheres.forEach((s) => {
          md += `- **${getLocalizedNodeTitle(s, lang)}** : ${s.status.toUpperCase()} (${getLocalizedNodeFile(s, lang) || getLocalizedNodeSource(s, lang)})\n`;
        });
      });
      md += `\n`;
    }

    if (docConfig.sections.econometrics) {
      md += `## ${t('doc.opt.econometrics.label')}\n`;
      md += `${docConfig.customNotes.methodologyNote.trim() || buildDefaultMethText()}\n\n`;
    }

    if (docConfig.sections.risks) {
      md += `## ${t('doc.opt.risks.label')}\n`;
      md += `${docConfig.customNotes.risksNote.trim() || buildDefaultRisksText()}\n\n`;
    }

    return md;
  }

  function handleDownloadMd() {
    const md = buildMarkdown();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${effectiveTitle.replace(/[^a-z0-9]/gi, '_').slice(0, 40)}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(t('doc.toastMd'));
  }

  function handleDownloadHtml() {
    const isDark = docConfig.theme === 'astral';
    const bg =
      docConfig.theme === 'paper'
        ? '#FBF9F5'
        : docConfig.theme === 'gallery'
          ? '#FFFFFF'
          : '#09090d';
    const fg = isDark ? '#f4f4f5' : '#171717';
    const muted = isDark ? '#a1a1aa' : '#57534e';
    const border = isDark ? 'rgba(255,255,255,0.16)' : '#e5e0d5';

    const sectionsHtml: string[] = [];

    if (docConfig.sections.execSummary) {
      const note = docConfig.customNotes.execNote.trim() || buildDefaultExecText();
      sectionsHtml.push(
        `<section><h2>${escapeHtml(t('doc.opt.execSummary.label'))}</h2><p>${escapeHtml(note)}</p></section>`
      );
    }

    if (projectData.isComptaMode && docConfig.sections.financials) {
      sectionsHtml.push(
        `<section><h2>${escapeHtml(t('doc.opt.financials.label'))} (${escapeHtml(comptaState.companyName)} — ${escapeHtml(comptaState.fiscalYear)})</h2>
        <table>
          <tr><th>${escapeHtml(t('compta.company'))}</th><th>${escapeHtml(comptaState.currency)}</th></tr>
          <tr><td>${escapeHtml(t('compta.caTotal'))}</td><td>${escapeHtml(fmtMoney(kpis.caTotal, comptaState.currency))}</td></tr>
          <tr><td>${escapeHtml(t('compta.va'))}</td><td>${escapeHtml(fmtMoney(kpis.va, comptaState.currency))}</td></tr>
          <tr><td>${escapeHtml(t('compta.ebe'))}</td><td>${escapeHtml(fmtMoney(kpis.ebe, comptaState.currency))}</td></tr>
          <tr><td>${escapeHtml(t('compta.netResult'))}</td><td>${escapeHtml(fmtMoney(kpis.netResult, comptaState.currency))}</td></tr>
          <tr><td>${escapeHtml(t('compta.frng'))}</td><td>${escapeHtml(fmtMoney(kpis.frng, comptaState.currency))}</td></tr>
          <tr><td>${escapeHtml(t('compta.bfr'))}</td><td>${escapeHtml(fmtMoney(kpis.bfr, comptaState.currency))}</td></tr>
          <tr><td>${escapeHtml(t('compta.netCash'))}</td><td>${escapeHtml(fmtMoney(kpis.tresoNette, comptaState.currency))}</td></tr>
        </table></section>`
      );
    }

    if (docConfig.sections.dataAudit) {
      const rows = projectData.poles
        .flatMap((p) =>
          p.subSpheres.map(
            (s) =>
              `<tr><td>${escapeHtml(getLocalizedNodeTitle(p, lang))}</td><td>${escapeHtml(getLocalizedNodeTitle(s, lang))}</td><td>${escapeHtml(s.status.toUpperCase())}</td><td>${escapeHtml(getLocalizedNodeFile(s, lang) || getLocalizedNodeSource(s, lang))}</td></tr>`
          )
        )
        .join('');
      sectionsHtml.push(
        `<section><h2>${escapeHtml(t('doc.opt.dataAudit.label'))}</h2>
        <table><tr><th>${escapeHtml(t('doc.colPole'))}</th><th>${escapeHtml(t('doc.colItem'))}</th><th>${escapeHtml(t('doc.colStatus'))}</th><th>${escapeHtml(t('doc.colSource'))}</th></tr>${rows}</table></section>`
      );
    }

    if (docConfig.sections.econometrics) {
      const note = docConfig.customNotes.methodologyNote.trim() || buildDefaultMethText();
      sectionsHtml.push(
        `<section><h2>${escapeHtml(t('doc.opt.econometrics.label'))}</h2><p>${escapeHtml(note)}</p></section>`
      );
    }

    if (docConfig.sections.risks) {
      const note = docConfig.customNotes.risksNote.trim() || buildDefaultRisksText();
      sectionsHtml.push(
        `<section><h2>${escapeHtml(t('doc.opt.risks.label'))}</h2><p>${escapeHtml(note)}</p></section>`
      );
    }

    const issuerHtml = projectData.isComptaMode
      ? docConfig.author || comptaState.companyName
      : docConfig.author || t('doc.defaultIssuer');
    const htmlLang = lang === 'zh' ? 'zh-CN' : lang;
    const html = `<!doctype html>
<html lang="${htmlLang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(effectiveTitle)}</title>
<style>
  body { margin: 0; padding: 48px 24px; background: ${bg}; color: ${fg}; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.65; }
  main { max-width: 820px; margin: 0 auto; }
  header { border-bottom: 1px solid ${border}; padding-bottom: 24px; margin-bottom: 28px; }
  .eyebrow { font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: ${muted}; }
  h1 { margin: 8px 0 6px; font-size: 30px; line-height: 1.2; }
  .subtitle { margin: 0; color: ${muted}; font-size: 15px; }
  section { margin-bottom: 28px; }
  h2 { font-size: 17px; border-bottom: 1px solid ${border}; padding-bottom: 8px; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid ${border}; padding: 8px 10px; text-align: left; }
  th { font-weight: 600; }
</style>
</head>
<body>
<main>
  <header>
    <div class="eyebrow">${escapeHtml(formatLabel)} · ${escapeHtml(t('doc.registerPrefix'))} ${escapeHtml(toneLabel)} · ${escapeHtml(dateStr)}</div>
    <h1>${escapeHtml(effectiveTitle)}</h1>
    <p class="subtitle">${escapeHtml(docConfig.subtitle)} — ${escapeHtml(issuerHtml)}</p>
  </header>
  ${sectionsHtml.join('\n  ')}
</main>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${effectiveTitle.replace(/[^a-z0-9]/gi, '_').slice(0, 40)}.html`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast(t('doc.toastHtml'));
  }

  async function handleDownloadPptx() {
    setExportingPptx(true);
    try {
      await generateMaestroPptx({
        projectData,
        comptaState,
        docConfig,
        lang,
        econSummary,
      });
      showToast(t('doc.toastPptx'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('doc.loadErr');
      showToast(msg);
    } finally {
      setExportingPptx(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#0b0c11] text-zinc-100 flex flex-col">
      {/* Standalone App Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#08090d]/95 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-white text-zinc-950 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-xs font-semibold tracking-[0.14em] text-white">
                {t('doc.title')}
              </span>
              <span className="font-mono-tabular text-[10px] px-2 py-0.5 rounded bg-emerald-400/15 border border-emerald-400/35 text-emerald-300">
                {t('doc.badge')}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              {linkId
                ? `#${linkId}${lastSyncedAt ? ' · Sync' : ''}`
                : t('doc.panelDesc')}
            </p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <div className="bg-black/50 border border-white/12 rounded-lg p-0.5 flex items-center">
            {(
              [
                { code: 'fr', label: 'FR' },
                { code: 'en', label: 'EN' },
                { code: 'zh', label: '中文' },
              ] as Array<{ code: LangCode; label: string }>
            ).map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setLang(item.code)}
                className={`font-mono-tabular px-2 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                  lang === item.code
                    ? 'bg-white text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={savingLink}
            onClick={() => void handleSaveShareLink()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-400/15 border border-emerald-400/45 text-emerald-300 hover:bg-emerald-400/25 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {savingLink ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Share2 className="w-3.5 h-3.5" />
            )}
            <span>{linkId ? t('doc.updateLink') : t('doc.createLink')}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyCurrentUrl()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedLink ? t('doc.copied') : t('doc.copyLink')}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.MD</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>.HTML</span>
          </button>

          <button
            type="button"
            disabled={exportingPptx}
            onClick={() => void handleDownloadPptx()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-400/45 bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {exportingPptx ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Presentation className="w-3.5 h-3.5" />
            )}
            <span>.PPTX</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white text-zinc-950 hover:bg-zinc-200 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t('doc.print')}</span>
          </button>

          <a
            href="/"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] text-zinc-400 hover:text-white border border-white/10 hover:border-white/30 whitespace-nowrap"
          >
            <span>{t('app.title')}</span>
            <ArrowUpRight className="w-3 h-3" />
          </a>
        </div>
      </header>

      {toastMsg && (
        <div className="fixed top-[68px] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#090a10] border border-white/30 font-mono-tabular text-xs text-white shadow-xl pointer-events-none">
          {toastMsg}
        </div>
      )}

      {loadNotice && (
        <div className="mx-6 mt-4 px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-400/35 text-xs text-amber-200">
          {loadNotice}
        </div>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center gap-3 text-sm text-zinc-400">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          <span>{t('doc.loading')}</span>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[390px_1fr] min-h-0">
          {/* Left Promptless Configurator */}
          <aside className="border-r border-white/10 bg-[#08090d] p-5 overflow-y-auto space-y-6">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('doc.panelTitle')}</span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                {t('doc.panelDesc')}
              </p>
            </div>

            {/* 1. Identification */}
            <section className="space-y-2.5">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                {t('doc.sec1')}
              </p>
              <label className="block">
                <span className="text-[11px] text-zinc-400">{t('doc.fieldTitle')}</span>
                <input
                  value={docConfig.customTitle}
                  onChange={(e) =>
                    setDocConfig((prev) => ({
                      ...prev,
                      customTitle: e.target.value,
                    }))
                  }
                  placeholder={getLocalizedNodeTitle(projectData, lang)}
                  className="mt-1 w-full bg-white/[0.04] border border-white/12 focus:border-white/40 rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-400">{t('doc.fieldSubtitle')}</span>
                <input
                  value={docConfig.subtitle}
                  onChange={(e) =>
                    setDocConfig((prev) => ({
                      ...prev,
                      subtitle: e.target.value,
                    }))
                  }
                  className="mt-1 w-full bg-white/[0.04] border border-white/12 focus:border-white/40 rounded-lg px-3 py-2 text-xs text-white outline-none"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] text-zinc-400">{t('doc.fieldAuthor')}</span>
                  <input
                    value={docConfig.author}
                    onChange={(e) =>
                      setDocConfig((prev) => ({
                        ...prev,
                        author: e.target.value,
                      }))
                    }
                    className="mt-1 w-full bg-white/[0.04] border border-white/12 focus:border-white/40 rounded-lg px-2.5 py-2 text-xs text-white outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-zinc-400">{t('doc.fieldEntity')}</span>
                  <input
                    value={comptaState.companyName}
                    onChange={(e) =>
                      setComptaState((prev) => ({
                        ...prev,
                        companyName: e.target.value,
                      }))
                    }
                    className="mt-1 w-full bg-white/[0.04] border border-white/12 focus:border-white/40 rounded-lg px-2.5 py-2 text-xs text-white outline-none"
                  />
                </label>
              </div>
            </section>

            {/* 2. Gabarit & Registre */}
            <section className="space-y-3">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                {t('doc.sec2')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {FORMAT_OPTIONS.map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    onClick={() =>
                      setDocConfig((prev) => ({ ...prev, format: f.id }))
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] border cursor-pointer transition-colors ${
                      docConfig.format === f.id
                        ? 'bg-white text-zinc-950 border-white font-semibold'
                        : 'bg-white/[0.03] border-white/12 text-zinc-300 hover:border-white/35'
                    }`}
                  >
                    {t(f.key)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {TONE_OPTIONS.map((tn) => (
                  <button
                    type="button"
                    key={tn.id}
                    onClick={() =>
                      setDocConfig((prev) => ({ ...prev, tone: tn.id }))
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] border cursor-pointer transition-colors ${
                      docConfig.tone === tn.id
                        ? 'bg-emerald-400/20 border-emerald-400 text-emerald-300 font-semibold'
                        : 'bg-white/[0.03] border-white/12 text-zinc-300 hover:border-white/35'
                    }`}
                  >
                    {t(tn.key)}
                  </button>
                ))}
              </div>
            </section>

            {/* 3. Thème Papier */}
            <section className="space-y-2">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                {t('doc.sec3')}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {THEMES.map((th) => (
                  <button
                    type="button"
                    key={th.id}
                    onClick={() =>
                      setDocConfig((prev) => ({ ...prev, theme: th.id }))
                    }
                    className={`p-2 rounded-lg border text-left cursor-pointer transition-all ${
                      docConfig.theme === th.id
                        ? 'border-white ring-1 ring-white'
                        : 'border-white/15 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <div
                      className={`h-6 rounded border border-black/15 mb-1.5 ${th.swatchBg}`}
                    />
                    <span className="text-[10px] text-zinc-200 block truncate">
                      {t(th.labelKey)}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* 4. Options de Mise en Page & Blocs */}
            <section className="space-y-2">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                {t('doc.sec4')}
              </p>

              <div className="grid grid-cols-2 gap-2 pb-1">
                <button
                  type="button"
                  onClick={() =>
                    setDocConfig((prev) => ({
                      ...prev,
                      includeCover: !prev.includeCover,
                    }))
                  }
                  className={`px-3 py-2 rounded-lg text-[11px] border text-left cursor-pointer ${
                    docConfig.includeCover
                      ? 'bg-white/12 border-white text-white font-medium'
                      : 'bg-white/[0.02] border-white/10 text-zinc-400'
                  }`}
                >
                  {t('doc.cover')} : {docConfig.includeCover ? t('doc.yes') : t('doc.no')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDocConfig((prev) => ({
                      ...prev,
                      includeToc: !prev.includeToc,
                    }))
                  }
                  className={`px-3 py-2 rounded-lg text-[11px] border text-left cursor-pointer ${
                    docConfig.includeToc
                      ? 'bg-white/12 border-white text-white font-medium'
                      : 'bg-white/[0.02] border-white/10 text-zinc-400'
                  }`}
                >
                  {t('doc.toc')} : {docConfig.includeToc ? t('doc.yes') : t('doc.no')}
                </button>
              </div>

              <div className="space-y-1.5">
                {SECTION_OPTIONS.filter(
                  (sec) => sec.key !== 'financials' || projectData.isComptaMode
                ).map((sec) => {
                  const active = docConfig.sections[sec.key];
                  return (
                    <button
                      type="button"
                      key={sec.key}
                      onClick={() =>
                        setDocConfig((prev) => ({
                          ...prev,
                          sections: {
                            ...prev.sections,
                            [sec.key]: !prev.sections[sec.key],
                          },
                        }))
                      }
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white/[0.02] border border-white/10 hover:border-white/30 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-100">
                          {t(sec.labelKey)}
                        </div>
                        <div className="text-[10px] text-zinc-500 truncate">
                          {t(sec.descKey)}
                        </div>
                      </div>
                      <span
                        className={`w-8 h-[18px] rounded-full relative shrink-0 transition-colors ${
                          active ? 'bg-emerald-400' : 'bg-white/15'
                        }`}
                      >
                        <span
                          className={`absolute top-[2px] w-3.5 h-3.5 rounded-full transition-all ${
                            active
                              ? 'left-[16px] bg-zinc-950'
                              : 'left-[2px] bg-zinc-400'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 5. Annotations Éditoriales Directes */}
            <section className="space-y-2.5">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                {t('doc.sec5')}
              </p>
              <label className="block">
                <span className="text-[11px] text-zinc-400">
                  {t('doc.execNoteLabel')}
                </span>
                <textarea
                  rows={2}
                  value={docConfig.customNotes.execNote}
                  onChange={(e) =>
                    setDocConfig((prev) => ({
                      ...prev,
                      customNotes: {
                        ...prev.customNotes,
                        execNote: e.target.value,
                      },
                    }))
                  }
                  placeholder={t('doc.execNotePh')}
                  className="mt-1 w-full bg-white/[0.04] border border-white/12 focus:border-white/40 rounded-lg px-3 py-2 text-xs text-white outline-none resize-y"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-400">
                  {t('doc.methNoteLabel')}
                </span>
                <textarea
                  rows={2}
                  value={docConfig.customNotes.methodologyNote}
                  onChange={(e) =>
                    setDocConfig((prev) => ({
                      ...prev,
                      customNotes: {
                        ...prev.customNotes,
                        methodologyNote: e.target.value,
                      },
                    }))
                  }
                  placeholder={t('doc.methNotePh')}
                  className="mt-1 w-full bg-white/[0.04] border border-white/12 focus:border-white/40 rounded-lg px-3 py-2 text-xs text-white outline-none resize-y"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-zinc-400">
                  {t('doc.riskNoteLabel')}
                </span>
                <textarea
                  rows={2}
                  value={docConfig.customNotes.risksNote}
                  onChange={(e) =>
                    setDocConfig((prev) => ({
                      ...prev,
                      customNotes: {
                        ...prev.customNotes,
                        risksNote: e.target.value,
                      },
                    }))
                  }
                  placeholder={t('doc.riskNotePh')}
                  className="mt-1 w-full bg-white/[0.04] border border-white/12 focus:border-white/40 rounded-lg px-3 py-2 text-xs text-white outline-none resize-y"
                />
              </label>
            </section>

            {/* 6. Import direct dans l'app externe */}
            <section className="space-y-2 pb-4">
              <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                {t('doc.sec6')}
              </p>
              <label className="flex items-center justify-center gap-2 border border-dashed border-white/25 hover:border-white bg-white/[0.02] hover:bg-white/[0.05] rounded-lg px-3 py-3 text-xs text-zinc-200 cursor-pointer">
                <Upload className="w-4 h-4 text-emerald-400" />
                <span>{t('doc.uploadCta')}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.pptx,.ppt,.pages,.xlsx,.xls,.csv,.txt,.md,.json"
                  className="hidden"
                  onChange={(e) => void handleImportSourceFile(e)}
                />
              </label>
            </section>
          </aside>

          {/* Right Live A4 Editorial Preview */}
          <main className="bg-[#12141c] p-6 sm:p-10 overflow-y-auto">
            <div
              id="doc-print-target"
              className={`max-w-[820px] mx-auto rounded-2xl border shadow-2xl p-8 sm:p-12 transition-colors ${activeThemeClasses.page}`}
            >
              {/* Cover Header */}
              {docConfig.includeCover ? (
                <div className={`pb-8 mb-8 border-b ${activeThemeClasses.border}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-mono-tabular text-[11px] uppercase tracking-[0.16em] ${activeThemeClasses.muted}`}
                    >
                      {formatLabel} · {t('doc.registerPrefix')} {toneLabel.toUpperCase()}
                    </span>
                    <span
                      className={`font-mono-tabular text-[11px] ${activeThemeClasses.muted}`}
                    >
                      {dateStr}
                    </span>
                  </div>
                  <h1
                    className={`text-3xl sm:text-4xl font-bold tracking-tight mt-4 leading-tight ${activeThemeClasses.heading}`}
                  >
                    {effectiveTitle}
                  </h1>
                  {docConfig.subtitle && (
                    <p className={`text-sm sm:text-base mt-2 ${activeThemeClasses.muted}`}>
                      {docConfig.subtitle}
                    </p>
                  )}
                  <div className="mt-6 flex flex-wrap items-center gap-4 text-xs">
                    <span>
                      <strong>{t('doc.issuerLabel')}</strong>{' '}
                      {projectData.isComptaMode
                        ? docConfig.author || comptaState.companyName
                        : docConfig.author || t('doc.defaultIssuer')}
                    </span>
                    {projectData.isComptaMode && (
                      <>
                        <span className={activeThemeClasses.muted}>·</span>
                        <span>
                          <strong>{t('doc.entityLabel')}</strong> {comptaState.companyName} (
                          {comptaState.fiscalYear})
                        </span>
                      </>
                    )}
                    <span className={activeThemeClasses.muted}>·</span>
                    <span className={`font-mono-tabular ${activeThemeClasses.accent}`}>
                      {t('doc.maturityLabel')} {kpis.pct}% ({kpis.verified}/{kpis.total})
                    </span>
                  </div>
                </div>
              ) : (
                <div className={`pb-4 mb-6 border-b ${activeThemeClasses.border}`}>
                  <h1
                    className={`text-2xl font-bold tracking-tight ${activeThemeClasses.heading}`}
                  >
                    {effectiveTitle}
                  </h1>
                  <p className={`font-mono-tabular text-[11px] mt-1 ${activeThemeClasses.muted}`}>
                    {formatLabel} ·{' '}
                    {projectData.isComptaMode
                      ? `${comptaState.companyName} · `
                      : ''}
                    {dateStr}
                  </p>
                </div>
              )}

              {/* Table of Contents */}
              {docConfig.includeToc && visibleSectionsList.length > 0 && (
                <div
                  className={`p-4 rounded-xl border mb-8 ${activeThemeClasses.card}`}
                >
                  <div className="flex items-center gap-2 font-mono-tabular text-[11px] uppercase tracking-[0.12em] mb-2.5">
                    <Layers className="w-3.5 h-3.5" />
                    <span>{t('doc.tocTitle')}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {visibleSectionsList.map((sec) => (
                      <div key={sec.key} className="font-medium">
                        {t(sec.labelKey)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Section 01: Executive Summary */}
              {docConfig.sections.execSummary && (
                <section className="mb-8">
                  <h2
                    className={`text-base font-semibold pb-2 mb-3 border-b ${activeThemeClasses.border} ${activeThemeClasses.heading}`}
                  >
                    {t('doc.opt.execSummary.label')}
                  </h2>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">
                    {docConfig.customNotes.execNote.trim() || buildDefaultExecText()}
                  </p>
                </section>
              )}

              {/* Section 02: Financials & SIG (only when isComptaMode is active) */}
              {projectData.isComptaMode && docConfig.sections.financials && (
                <section className="mb-8">
                  <h2
                    className={`text-base font-semibold pb-2 mb-3 border-b ${activeThemeClasses.border} ${activeThemeClasses.heading}`}
                  >
                    {t('doc.opt.financials.label')}
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                    <div className={`p-3 rounded-lg border ${activeThemeClasses.card}`}>
                      <div className={`text-[10px] uppercase ${activeThemeClasses.muted}`}>
                        {t('compta.caTotal')}
                      </div>
                      <div className="font-mono-tabular text-sm font-bold mt-1">
                        {fmtMoney(kpis.caTotal, comptaState.currency)}
                      </div>
                    </div>
                    <div className={`p-3 rounded-lg border ${activeThemeClasses.card}`}>
                      <div className={`text-[10px] uppercase ${activeThemeClasses.muted}`}>
                        {t('compta.ebe')}
                      </div>
                      <div className="font-mono-tabular text-sm font-bold mt-1">
                        {fmtMoney(kpis.ebe, comptaState.currency)}
                      </div>
                    </div>
                    <div className={`p-3 rounded-lg border ${activeThemeClasses.card}`}>
                      <div className={`text-[10px] uppercase ${activeThemeClasses.muted}`}>
                        {t('compta.netResult')}
                      </div>
                      <div
                        className={`font-mono-tabular text-sm font-bold mt-1 ${
                          kpis.netResult >= 0 ? activeThemeClasses.accent : 'text-amber-600'
                        }`}
                      >
                        {fmtMoney(kpis.netResult, comptaState.currency)}
                      </div>
                    </div>
                    <div className={`p-3 rounded-lg border ${activeThemeClasses.card}`}>
                      <div className={`text-[10px] uppercase ${activeThemeClasses.muted}`}>
                        {t('compta.netCash')}
                      </div>
                      <div className="font-mono-tabular text-sm font-bold mt-1">
                        {fmtMoney(kpis.tresoNette, comptaState.currency)}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`text-xs font-mono-tabular flex flex-wrap gap-x-6 gap-y-1 ${activeThemeClasses.muted}`}
                  >
                    <span>
                      {t('compta.va')} : {fmtMoney(kpis.va, comptaState.currency)}
                    </span>
                    <span>{t('compta.frng')} : {fmtMoney(kpis.frng, comptaState.currency)}</span>
                    <span>{t('compta.bfr')} : {fmtMoney(kpis.bfr, comptaState.currency)}</span>
                    <span>
                      {t('compta.employee')} : {comptaState.empName} (
                      {fmtMoney(comptaState.baseGross, comptaState.currency)})
                    </span>
                  </div>
                </section>
              )}

              {/* Section 03: Data & Document Audit Registry */}
              {docConfig.sections.dataAudit && (
                <section className="mb-8">
                  <h2
                    className={`text-base font-semibold pb-2 mb-3 border-b ${activeThemeClasses.border} ${activeThemeClasses.heading}`}
                  >
                    {t('doc.opt.dataAudit.label')}
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className={`border-b ${activeThemeClasses.border}`}>
                          <th className="py-2 pr-3 text-left font-semibold">{t('doc.colPole')}</th>
                          <th className="py-2 pr-3 text-left font-semibold">{t('doc.colItem')}</th>
                          <th className="py-2 pr-3 text-left font-semibold">{t('doc.colStatus')}</th>
                          <th className="py-2 text-left font-semibold">{t('doc.colSource')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {projectData.poles.flatMap((p) =>
                          p.subSpheres.map((s) => (
                            <tr
                              key={`${p.id}_${s.id}`}
                              className={`border-b ${activeThemeClasses.border}`}
                            >
                              <td className="py-2 pr-3 font-medium">{getLocalizedNodeTitle(p, lang)}</td>
                              <td className="py-2 pr-3">{getLocalizedNodeTitle(s, lang)}</td>
                              <td className="py-2 pr-3 font-mono-tabular">
                                {s.status.toUpperCase()}
                              </td>
                              <td className="py-2 font-mono-tabular">
                                {getLocalizedNodeFile(s, lang) || getLocalizedNodeSource(s, lang)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Section 04: Architecture & Methodology */}
              {docConfig.sections.econometrics && (
                <section className="mb-8">
                  <h2
                    className={`text-base font-semibold pb-2 mb-3 border-b ${activeThemeClasses.border} ${activeThemeClasses.heading}`}
                  >
                    {t('doc.opt.econometrics.label')}
                  </h2>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap mb-3">
                    {docConfig.customNotes.methodologyNote.trim() || buildDefaultMethText()}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {projectData.poles.map((p) => (
                      <div
                        key={p.id}
                        className={`p-3 rounded-lg border text-xs ${activeThemeClasses.card}`}
                      >
                        <div className="font-semibold">{getLocalizedNodeTitle(p, lang)}</div>
                        <div className={`mt-0.5 ${activeThemeClasses.muted}`}>
                          {getLocalizedNodeDescription(p, lang)}
                        </div>
                      </div>
                    ))}
                  </div>

                  {econSummary.adfResults.some((r) => r.ok) && (
                    <div className={`mt-4 p-3.5 rounded-lg border ${activeThemeClasses.card}`}>
                      <div className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider mb-2">
                        {lang === 'en'
                          ? `ADF Tests (MacKinnon) · ${econSummary.series.length} series`
                          : lang === 'zh'
                            ? `ADF 单位根检验 (MacKinnon) · ${econSummary.series.length} 个序列`
                            : `Tests ADF (MacKinnon) · ${econSummary.series.length} série(s)`}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px] font-mono-tabular border-collapse">
                          <thead>
                            <tr className={`border-b ${activeThemeClasses.border}`}>
                              <th className="py-1 pr-2 text-left">
                                {lang === 'en' ? 'Series' : lang === 'zh' ? '序列' : 'Série'}
                              </th>
                              <th className="py-1 pr-2 text-right">N</th>
                              <th className="py-1 pr-2 text-right">Lag</th>
                              <th className="py-1 pr-2 text-right">Stat. τ</th>
                              <th className="py-1 pr-2 text-right">CV 5%</th>
                              <th className="py-1 text-right">
                                {lang === 'en' ? 'Order' : lang === 'zh' ? '阶数' : 'Ordre'}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {econSummary.adfResults
                              .filter((r) => r.ok)
                              .map((r) => (
                                <tr key={r.seriesName} className={`border-b ${activeThemeClasses.border}`}>
                                  <td className="py-1 pr-2">{r.seriesName}</td>
                                  <td className="py-1 pr-2 text-right">{r.nEffective}</td>
                                  <td className="py-1 pr-2 text-right">{r.lag}</td>
                                  <td className="py-1 pr-2 text-right">{r.statistic.toFixed(4)}</td>
                                  <td className="py-1 pr-2 text-right">{r.criticalValues.p5.toFixed(3)}</td>
                                  <td className={`py-1 text-right font-semibold ${r.isStationaryAt5 ? activeThemeClasses.accent : 'text-amber-500'}`}>
                                    {r.integrationOrder}
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {econSummary.grangerPairs.some((g) => g.ok) && (
                    <div className={`mt-3 p-3.5 rounded-lg border ${activeThemeClasses.card}`}>
                      <div className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider mb-2">
                        {lang === 'en'
                          ? 'Granger Causality'
                          : lang === 'zh'
                            ? '格兰杰因果检验'
                            : 'Causalité de Granger'}
                      </div>
                      <div className="space-y-1 text-[11px] font-mono-tabular">
                        {econSummary.grangerPairs
                          .filter((g) => g.ok)
                          .map((g, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-2">
                              <span>
                                {g.causeName} → {g.effectName} (lag={g.lag})
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span>
                                  F={g.fStat.toFixed(3)} · p={g.pValue.toFixed(4)}
                                </span>
                                {g.causalityAt5 ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500 inline" />
                                ) : (
                                  <span>—</span>
                                )}
                              </span>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Section 05: Governance & Risks */}
              {docConfig.sections.risks && (
                <section>
                  <h2
                    className={`text-base font-semibold pb-2 mb-3 border-b ${activeThemeClasses.border} ${activeThemeClasses.heading}`}
                  >
                    {t('doc.opt.risks.label')}
                  </h2>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">
                    {docConfig.customNotes.risksNote.trim() || buildDefaultRisksText()}
                  </p>
                </section>
              )}
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
