import PptxGenJS from 'pptxgenjs';
import type {
  ComptaState,
  DocConfig,
  DocTheme,
  LangCode,
  ProjectData,
  SubSphere,
} from '../types/maestro';
import { DEFAULT_DOC_CONFIG, fmtMoney } from '../data/presets';
import {
  computeProjectEconometricSummary,
  type ProjectEconometricSummary,
} from './econometricsEngine';

export interface GeneratePptxOptions {
  projectData: ProjectData;
  comptaState: ComptaState;
  docConfig?: DocConfig;
  lang: LangCode;
  econSummary?: ProjectEconometricSummary;
}

interface Palette {
  bg: string;
  fg: string;
  muted: string;
  cardBg: string;
  border: string;
  accent: string;
  headerFill: string;
  headerFg: string;
  altRow: string;
  warn: string;
}

function getThemePalette(theme: DocTheme): Palette {
  if (theme === 'paper') {
    return {
      bg: 'FBF9F5',
      fg: '171717',
      muted: '57534E',
      cardBg: 'F4F0E8',
      border: 'DED8CA',
      accent: '047857',
      headerFill: '1C1917',
      headerFg: 'FBF9F5',
      altRow: 'F7F4EC',
      warn: 'B45309',
    };
  }
  if (theme === 'gallery') {
    return {
      bg: 'FFFFFF',
      fg: '09090B',
      muted: '52525B',
      cardBg: 'F4F4F5',
      border: 'E4E4E7',
      accent: '059669',
      headerFill: '18181B',
      headerFg: 'FFFFFF',
      altRow: 'FAFAFA',
      warn: 'D97706',
    };
  }
  return {
    bg: '09090D',
    fg: 'F4F4F5',
    muted: 'A1A1AA',
    cardBg: '14141C',
    border: '272734',
    accent: '34D399',
    headerFill: '1E293B',
    headerFg: 'F8FAFC',
    altRow: '111119',
    warn: 'FBBF24',
  };
}

function flattenSubSpheres(
  subs: SubSphere[],
  poleName: string,
  prefix = ''
): Array<{
  poleName: string;
  itemName: string;
  status: string;
  source: string;
  rowsChars: string;
  rawContent: string;
}> {
  const rows: Array<{
    poleName: string;
    itemName: string;
    status: string;
    source: string;
    rowsChars: string;
    rawContent: string;
  }> = [];

  for (const s of subs) {
    const label = prefix ? `${prefix} › ${s.name}` : s.name;
    const statsParts: string[] = [];
    if (s.audit?.rows) statsParts.push(`${s.audit.rows} L`);
    if (s.audit?.chars) statsParts.push(`${s.audit.chars} c`);
    rows.push({
      poleName,
      itemName: label,
      status: s.status.toUpperCase(),
      source: s.file || s.source || '—',
      rowsChars: statsParts.join(' · ') || (s.rawContent ? `${s.rawContent.length} c` : '—'),
      rawContent: s.rawContent || '',
    });
    if (s.children && s.children.length > 0) {
      rows.push(...flattenSubSpheres(s.children, poleName, label));
    }
  }
  return rows;
}

function cleanSnippet(text: string, maxLines = 6, maxChars = 620): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^---+$/.test(l))
    .slice(0, maxLines);
  const joined = lines.join('\n');
  return joined.length > maxChars ? `${joined.slice(0, maxChars - 3)}...` : joined;
}

export async function generateMaestroPptx({
  projectData,
  comptaState,
  docConfig = DEFAULT_DOC_CONFIG,
  lang,
  econSummary,
}: GeneratePptxOptions): Promise<string> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  const effectiveTitle = docConfig.customTitle.trim() || projectData.title || 'MAESTRO OS';
  const issuer = projectData.isComptaMode
    ? docConfig.author || comptaState.companyName
    : docConfig.author || (lang === 'en' ? 'Project Team' : lang === 'zh' ? '项目团队' : 'Équipe Projet');

  pptx.title = effectiveTitle;
  pptx.author = issuer;
  pptx.company = projectData.isComptaMode ? comptaState.companyName : 'MAESTRO OS';
  pptx.subject = docConfig.subtitle || projectData.domain || effectiveTitle;

  const pal = getThemePalette(docConfig.theme);
  const dateLocale = lang === 'en' ? 'en-US' : lang === 'zh' ? 'zh-CN' : 'fr-FR';
  const dateStr = new Date().toLocaleDateString(dateLocale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const allSubs = projectData.poles.flatMap((p) => flattenSubSpheres(p.subSpheres, p.name));
  const totalSubs = allSubs.length;
  const verifiedSubs = allSubs.filter((s) => s.status === 'VERIFIED').length;
  const warnSubs = allSubs.filter((s) => s.status === 'WARNING').length;
  const pct = totalSubs ? Math.round((verifiedSubs / totalSubs) * 100) : 0;

  const computedEcon = econSummary ?? computeProjectEconometricSummary(projectData);

  const labels = {
    fr: {
      toc: 'Sommaire Exécutif',
      exec: '01. Résumé Exécutif & Synthèse',
      financials: '02. États Financiers & SIG',
      registry: '03. Registre des Pièces & Audit',
      poleInsights: '04. Synthèse des Données Importées',
      studyTitle: 'Synthèse Pédagogique & Chapitres',
      econTitle: '05. Analyse Économétrique (ADF & Granger)',
      risksTitle: 'Gouvernance, Limites & Traçabilité',
      emptyTitle: 'Aucune donnée importée pour le moment',
      emptyDesc:
        'Importez des fichiers (.PDF, .DOCX, .PPTX, .XLSX, .CSV) ou créez des pôles dans MAESTRO OS pour peupler automatiquement cette présentation.',
      pole: 'Pôle',
      component: 'Composant / Pièce',
      status: 'Statut',
      source: 'Fichier / Source',
      volume: 'Volume',
      maturity: 'Maturité',
      polesCount: 'Pôles actifs',
      alerts: 'Alertes audit',
      seriesCount: 'Séries numériques',
    },
    en: {
      toc: 'Executive Contents',
      exec: '01. Executive Summary',
      financials: '02. Financial Statements & KPIs',
      registry: '03. Imported Files & Audit Registry',
      poleInsights: '04. Imported Content Highlights',
      studyTitle: 'Course Summary & Key Chapters',
      econTitle: '05. Econometric Analysis (ADF & Granger)',
      risksTitle: 'Governance, Scope & Traceability',
      emptyTitle: 'No Imported Data Yet',
      emptyDesc:
        'Import documents (.PDF, .DOCX, .PPTX, .XLSX, .CSV) or build poles in MAESTRO OS to populate these slides dynamically.',
      pole: 'Pole',
      component: 'Deliverable',
      status: 'Status',
      source: 'File / Source',
      volume: 'Size',
      maturity: 'Maturity',
      polesCount: 'Active Poles',
      alerts: 'Audit Alerts',
      seriesCount: 'Numeric Series',
    },
    zh: {
      toc: '执行目录',
      exec: '01. 执行摘要与战略概览',
      financials: '02. 财务报表与关键指标',
      registry: '03. 导入文件与审计清单',
      poleInsights: '04. 导入资料核心摘要',
      studyTitle: '课程摘要与核心章节',
      econTitle: '05. 计量经济检验 (ADF 与 Granger)',
      risksTitle: '治理边界与可追溯性',
      emptyTitle: '暂未导入项目数据',
      emptyDesc:
        '请在 MAESTRO OS 中导入文件 (.PDF, .DOCX, .PPTX, .XLSX, .CSV) 或创建模块，以自动生成对应幻灯片内容。',
      pole: '模块',
      component: '交付组件',
      status: '状态',
      source: '文件 / 来源',
      volume: '数据量',
      maturity: '成熟度',
      polesCount: '活跃模块',
      alerts: '审计告警',
      seriesCount: '数值序列',
    },
  }[lang];

  let slideCount = 0;
  const addThemedSlide = (headerTitle?: string) => {
    slideCount++;
    const slide = pptx.addSlide();
    slide.background = { color: pal.bg };
    if (headerTitle) {
      slide.addShape('rect', {
        x: 0.5,
        y: 0.35,
        w: 0.08,
        h: 0.38,
        fill: { color: pal.accent },
        line: { color: pal.accent, width: 0 },
      });
      slide.addText(headerTitle, {
        x: 0.68,
        y: 0.32,
        w: 8.8,
        h: 0.44,
        fontSize: 19,
        bold: true,
        color: pal.fg,
      });
      slide.addShape('line', {
        x: 0.5,
        y: 0.85,
        w: 9.0,
        h: 0,
        line: { color: pal.border, width: 1 },
      });
    }
    slide.addText(`${effectiveTitle}  ·  ${dateStr}  ·  #${slideCount}`, {
      x: 0.5,
      y: 5.26,
      w: 9.0,
      h: 0.25,
      fontSize: 8.5,
      color: pal.muted,
      align: 'right',
    });
    return slide;
  };

  // 1. Cover Slide
  if (docConfig.includeCover) {
    const cover = addThemedSlide();
    cover.addShape('rect', {
      x: 0.6,
      y: 1.05,
      w: 0.1,
      h: 2.55,
      fill: { color: pal.accent },
      line: { color: pal.accent, width: 0 },
    });
    cover.addText(
      `${docConfig.format.toUpperCase()}  ·  ${docConfig.tone.toUpperCase()}${projectData.domain ? `  ·  ${projectData.domain.toUpperCase()}` : ''}`,
      {
        x: 0.88,
        y: 1.08,
        w: 8.5,
        h: 0.35,
        fontSize: 10.5,
        bold: true,
        color: pal.accent,
      }
    );
    cover.addText(effectiveTitle, {
      x: 0.88,
      y: 1.48,
      w: 8.5,
      h: 1.25,
      fontSize: 30,
      bold: true,
      color: pal.fg,
      valign: 'top',
    });
    if (docConfig.subtitle) {
      cover.addText(docConfig.subtitle, {
        x: 0.88,
        y: 2.75,
        w: 8.4,
        h: 0.65,
        fontSize: 14,
        color: pal.muted,
      });
    }

    // Cover KPI Strip
    const coverMetrics = [
      { label: labels.polesCount, value: String(projectData.poles.length) },
      { label: labels.maturity, value: `${pct}% (${verifiedSubs}/${totalSubs})` },
      { label: labels.alerts, value: String(warnSubs) },
      { label: labels.seriesCount, value: String(computedEcon.series.length) },
    ];
    coverMetrics.forEach((m, idx) => {
      const boxX = 0.88 + idx * 2.18;
      cover.addShape('rect', {
        x: boxX,
        y: 3.72,
        w: 2.02,
        h: 0.92,
        fill: { color: pal.cardBg },
        line: { color: pal.border, width: 1 },
      });
      cover.addText(m.label.toUpperCase(), {
        x: boxX + 0.14,
        y: 3.82,
        w: 1.74,
        h: 0.25,
        fontSize: 8.5,
        color: pal.muted,
      });
      cover.addText(m.value, {
        x: boxX + 0.14,
        y: 4.1,
        w: 1.74,
        h: 0.42,
        fontSize: 16,
        bold: true,
        color: idx === 1 ? pal.accent : pal.fg,
      });
    });

    cover.addText(`${issuer}  ·  ${dateStr}`, {
      x: 0.88,
      y: 4.82,
      w: 8.4,
      h: 0.3,
      fontSize: 10.5,
      color: pal.muted,
    });
  }

  // 2. Executive Summary + TOC Slide
  if (docConfig.sections.execSummary || docConfig.includeToc) {
    const slide = addThemedSlide(
      docConfig.sections.execSummary ? labels.exec : labels.toc
    );

    const execBody =
      docConfig.customNotes.execNote.trim() ||
      (projectData.poles.length === 0
        ? labels.emptyDesc
        : lang === 'en'
          ? `Consolidation of ${verifiedSubs} verified deliverables out of ${totalSubs} components (${pct}% maturity) across ${projectData.poles.length} operational poles.`
          : lang === 'zh'
            ? `汇总 ${projectData.poles.length} 个运营模块中共 ${totalSubs} 项组件（已完成验证 ${verifiedSubs} 项，成熟度 ${pct}%）。`
            : `Consolidation de ${verifiedSubs} livrables validés sur ${totalSubs} composants (${pct}% de maturité) répartis sur ${projectData.poles.length} pôles opérationnels.`);

    slide.addShape('rect', {
      x: 0.5,
      y: 1.05,
      w: 9.0,
      h: 1.35,
      fill: { color: pal.cardBg },
      line: { color: pal.border, width: 1 },
    });
    slide.addText(execBody, {
      x: 0.7,
      y: 1.18,
      w: 8.6,
      h: 1.1,
      fontSize: 12.5,
      color: pal.fg,
      valign: 'top',
    });

    if (projectData.poles.length > 0) {
      const poleBoxes = projectData.poles.slice(0, 6);
      poleBoxes.forEach((p, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const bx = 0.5 + col * 4.6;
        const by = 2.6 + row * 0.85;
        slide.addShape('rect', {
          x: bx,
          y: by,
          w: 4.4,
          h: 0.74,
          fill: { color: pal.cardBg },
          line: { color: pal.border, width: 1 },
        });
        slide.addText(p.name, {
          x: bx + 0.14,
          y: by + 0.08,
          w: 3.3,
          h: 0.28,
          fontSize: 11,
          bold: true,
          color: pal.fg,
        });
        slide.addText(`${p.subSpheres.length} item(s)`, {
          x: bx + 3.45,
          y: by + 0.08,
          w: 0.85,
          h: 0.28,
          fontSize: 9.5,
          color: pal.accent,
          align: 'right',
        });
        slide.addText(p.role || '—', {
          x: bx + 0.14,
          y: by + 0.36,
          w: 4.12,
          h: 0.3,
          fontSize: 9,
          color: pal.muted,
        });
      });
    } else {
      slide.addText(labels.emptyTitle, {
        x: 0.5,
        y: 2.85,
        w: 9.0,
        h: 0.45,
        fontSize: 15,
        bold: true,
        color: pal.warn,
        align: 'center',
      });
    }
  }

  // 3. Financials & SIG Slide (when isComptaMode is active)
  if (projectData.isComptaMode && docConfig.sections.financials) {
    const caTotal = comptaState.salesGoods + comptaState.salesServices;
    const va = caTotal - comptaState.costGoods - comptaState.externalCharges;
    const ebe = va - comptaState.taxesDuties - comptaState.payrollTotal;
    const rcai = ebe - comptaState.depreciation + comptaState.financialNet;
    const netResult = rcai > 0 ? rcai * (1 - comptaState.corpTaxRate / 100) : rcai;
    const capitauxPropres = comptaState.shareCapital + comptaState.reservesRetained + netResult;
    const frng = capitauxPropres + comptaState.financialDebt - comptaState.fixedAssetsNet;
    const bfr =
      comptaState.inventoryVal +
      comptaState.receivablesClients -
      (comptaState.payablesSuppliers + comptaState.taxSocialDebt);
    const tresoNette = frng - bfr;

    const slide = addThemedSlide(
      `${labels.financials} (${comptaState.companyName} · ${comptaState.fiscalYear})`
    );

    const kpiCards = [
      { k: 'CA Total', v: fmtMoney(caTotal, comptaState.currency) },
      { k: 'EBE / EBITDA', v: fmtMoney(ebe, comptaState.currency) },
      { k: 'Résultat Net', v: fmtMoney(netResult, comptaState.currency) },
      { k: 'Trésorerie Nette', v: fmtMoney(tresoNette, comptaState.currency) },
    ];
    kpiCards.forEach((c, idx) => {
      const bx = 0.5 + idx * 2.3;
      slide.addShape('rect', {
        x: bx,
        y: 1.05,
        w: 2.12,
        h: 0.95,
        fill: { color: pal.cardBg },
        line: { color: pal.border, width: 1 },
      });
      slide.addText(c.k, {
        x: bx + 0.14,
        y: 1.15,
        w: 1.84,
        h: 0.25,
        fontSize: 9,
        color: pal.muted,
      });
      slide.addText(c.v, {
        x: bx + 0.14,
        y: 1.44,
        w: 1.84,
        h: 0.42,
        fontSize: 15,
        bold: true,
        color: idx === 2 && netResult < 0 ? pal.warn : pal.accent,
      });
    });

    const finRows: PptxGenJS.TableRow[] = [
      [
        { text: 'Indicateur PCG', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
        { text: 'Valeur', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
        { text: 'Équilibre Bilan / Paie', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
        { text: 'Montant', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
      ],
      [
        { text: 'Valeur Ajoutée (VA)' },
        { text: fmtMoney(va, comptaState.currency) },
        { text: 'FRNG' },
        { text: fmtMoney(frng, comptaState.currency) },
      ],
      [
        { text: 'EBE (EBITDA)' },
        { text: fmtMoney(ebe, comptaState.currency) },
        { text: 'BFR' },
        { text: fmtMoney(bfr, comptaState.currency) },
      ],
      [
        { text: 'RCAI' },
        { text: fmtMoney(rcai, comptaState.currency) },
        { text: 'Actif Immobilisé Net' },
        { text: fmtMoney(comptaState.fixedAssetsNet, comptaState.currency) },
      ],
      [
        { text: 'Charges Personnel (64)' },
        { text: fmtMoney(comptaState.payrollTotal, comptaState.currency) },
        { text: `Paie (${comptaState.empName})` },
        { text: fmtMoney(comptaState.baseGross, comptaState.currency) },
      ],
    ];

    slide.addTable(finRows, {
      x: 0.5,
      y: 2.25,
      w: 9.0,
      colW: [2.6, 1.9, 2.6, 1.9],
      border: { pt: 0.75, color: pal.border },
      fill: { color: pal.bg },
      color: pal.fg,
      fontSize: 10.5,
      margin: [0.07, 0.1, 0.07, 0.1],
    });
  }

  // 4. Imported Files & Audit Registry Slides (paginated at 8 rows per slide)
  if (docConfig.sections.dataAudit && allSubs.length > 0) {
    const pageSize = 8;
    for (let start = 0; start < allSubs.length; start += pageSize) {
      const chunk = allSubs.slice(start, start + pageSize);
      const slide = addThemedSlide(
        allSubs.length > pageSize
          ? `${labels.registry} (${Math.floor(start / pageSize) + 1}/${Math.ceil(allSubs.length / pageSize)})`
          : labels.registry
      );

      const tableRows: PptxGenJS.TableRow[] = [
        [
          { text: labels.pole, options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: labels.component, options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: labels.status, options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: labels.source, options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: labels.volume, options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
        ],
        ...chunk.map((item, idx) => {
          const rowFill = idx % 2 === 1 ? { color: pal.altRow } : { color: pal.bg };
          const statusColor =
            item.status === 'VERIFIED'
              ? pal.accent
              : item.status === 'WARNING'
                ? pal.warn
                : pal.muted;
          return [
            { text: item.poleName.slice(0, 28), options: { fill: rowFill } },
            { text: item.itemName.slice(0, 32), options: { fill: rowFill } },
            { text: item.status, options: { fill: rowFill, bold: true, color: statusColor } },
            { text: item.source.slice(0, 28), options: { fill: rowFill } },
            { text: item.rowsChars, options: { fill: rowFill } },
          ];
        }),
      ];

      slide.addTable(tableRows, {
        x: 0.5,
        y: 1.05,
        w: 9.0,
        colW: [1.85, 2.5, 1.15, 2.3, 1.2],
        border: { pt: 0.75, color: pal.border },
        color: pal.fg,
        fontSize: 9.5,
        margin: [0.06, 0.08, 0.06, 0.08],
      });
    }
  }

  // 5. Imported Document Content Highlights (real extracted rawContent from user files!)
  const subsWithContent = allSubs.filter((s) => s.rawContent.trim().length > 0);
  if (subsWithContent.length > 0) {
    const perSlide = 2;
    for (let i = 0; i < subsWithContent.length; i += perSlide) {
      const pair = subsWithContent.slice(i, i + perSlide);
      const slide = addThemedSlide(labels.poleInsights);
      pair.forEach((item, idx) => {
        const cardY = 1.05 + idx * 2.02;
        slide.addShape('rect', {
          x: 0.5,
          y: cardY,
          w: 9.0,
          h: 1.86,
          fill: { color: pal.cardBg },
          line: { color: pal.border, width: 1 },
        });
        slide.addText(`${item.poleName}  ›  ${item.itemName}  (${item.source})`, {
          x: 0.68,
          y: cardY + 0.1,
          w: 8.64,
          h: 0.3,
          fontSize: 11,
          bold: true,
          color: pal.accent,
        });
        slide.addText(cleanSnippet(item.rawContent, 6, 540), {
          x: 0.68,
          y: cardY + 0.44,
          w: 8.64,
          h: 1.32,
          fontSize: 9.5,
          color: pal.fg,
          valign: 'top',
        });
      });
    }
  }

  // 6. Study Mode Chapters Slide (when isStudyMode is active)
  if (projectData.isStudyMode && projectData.studyData) {
    const sd = projectData.studyData;
    const slide = addThemedSlide(`${labels.studyTitle} — ${sd.subject}`);
    const blocks = sd.summaryBlocks.slice(0, 4);
    blocks.forEach((blk, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 0.5 + col * 4.6;
      const by = 1.05 + row * 1.98;
      slide.addShape('rect', {
        x: bx,
        y: by,
        w: 4.4,
        h: 1.82,
        fill: { color: pal.cardBg },
        line: { color: pal.border, width: 1 },
      });
      slide.addText(`[${blk.category.toUpperCase()}] ${blk.title}`, {
        x: bx + 0.15,
        y: by + 0.1,
        w: 4.1,
        h: 0.32,
        fontSize: 10.5,
        bold: true,
        color: pal.accent,
      });
      slide.addText(cleanSnippet(blk.content, 5, 280), {
        x: bx + 0.15,
        y: by + 0.46,
        w: 4.1,
        h: 1.24,
        fontSize: 9.5,
        color: pal.fg,
        valign: 'top',
      });
    });
  }

  // 7. Real Econometric Analysis Slide (computed via OLS / ADF / Granger)
  if (
    docConfig.sections.econometrics &&
    (computedEcon.adfResults.length > 0 || computedEcon.grangerPairs.length > 0 || docConfig.customNotes.methodologyNote.trim())
  ) {
    const slide = addThemedSlide(labels.econTitle);
    let cursorY = 1.02;

    if (docConfig.customNotes.methodologyNote.trim()) {
      slide.addText(cleanSnippet(docConfig.customNotes.methodologyNote, 3, 280), {
        x: 0.5,
        y: cursorY,
        w: 9.0,
        h: 0.62,
        fontSize: 10,
        color: pal.muted,
      });
      cursorY += 0.68;
    }

    const validAdf = computedEcon.adfResults.filter((r) => r.ok);
    if (validAdf.length > 0) {
      const adfRows: PptxGenJS.TableRow[] = [
        [
          { text: 'Série', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'N (eff)', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'Lag', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'Stat. ADF (τ)', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'CV 5%', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'p-val approx', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'Ordre', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
        ],
        ...validAdf.slice(0, 5).map((r) => [
          { text: r.seriesName.slice(0, 26) },
          { text: `${r.nEffective}` },
          { text: `${r.lag}` },
          { text: r.statistic.toFixed(4) },
          { text: r.criticalValues.p5.toFixed(3) },
          { text: r.pValueApprox.toFixed(4) },
          {
            text: r.integrationOrder,
            options: {
              bold: true,
              color: r.isStationaryAt5 ? pal.accent : pal.warn,
            },
          },
        ]),
      ];

      slide.addTable(adfRows, {
        x: 0.5,
        y: cursorY,
        w: 9.0,
        colW: [2.5, 0.9, 0.6, 1.35, 1.05, 1.3, 1.3],
        border: { pt: 0.75, color: pal.border },
        fill: { color: pal.bg },
        color: pal.fg,
        fontSize: 9,
        margin: [0.05, 0.07, 0.05, 0.07],
      });
      cursorY += Math.min(validAdf.length, 5) * 0.34 + 0.45;
    }

    const validGranger = computedEcon.grangerPairs.filter((g) => g.ok);
    if (validGranger.length > 0 && cursorY < 3.9) {
      const gRows: PptxGenJS.TableRow[] = [
        [
          { text: 'Hypothèse Granger (H0 : non-causalité)', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'Lag', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'F-Stat', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'p-value', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
          { text: 'Verdict (5%)', options: { bold: true, fill: { color: pal.headerFill }, color: pal.headerFg } },
        ],
        ...validGranger.slice(0, 4).map((g) => [
          { text: `${g.causeName} → ${g.effectName}`.slice(0, 40) },
          { text: `${g.lag}` },
          { text: g.fStat.toFixed(4) },
          { text: g.pValue.toFixed(4) },
          {
            text: g.causalityAt5 ? 'Rejet H0 (Causal)' : 'Non-significatif',
            options: {
              bold: true,
              color: g.causalityAt5 ? pal.accent : pal.muted,
            },
          },
        ]),
      ];

      slide.addTable(gRows, {
        x: 0.5,
        y: cursorY,
        w: 9.0,
        colW: [3.6, 0.7, 1.3, 1.3, 2.1],
        border: { pt: 0.75, color: pal.border },
        fill: { color: pal.bg },
        color: pal.fg,
        fontSize: 9,
        margin: [0.05, 0.07, 0.05, 0.07],
      });
    }
  }

  // 8. Governance & Risks Slide
  if (docConfig.sections.risks) {
    const slide = addThemedSlide(labels.risksTitle);
    const riskText =
      docConfig.customNotes.risksNote.trim() ||
      (lang === 'en'
        ? `Automated audit: ${warnSubs} active warning(s) across ${totalSubs} component(s). Statistical metrics and accounting ratios are strictly derived from imported or entered project inputs.`
        : lang === 'zh'
          ? `自动审计：在 ${totalSubs} 项组件中共发现 ${warnSubs} 项告警。所有统计检验与财务指标均基于真实导入与录入数据进行精确计算。`
          : `Audit automatisé : ${warnSubs} alerte(s) active(s) sur ${totalSubs} composant(s). Les tests statistiques (ADF, Granger, ARDL) et soldes comptables sont calculés sans données factices à partir des séries et pièces importées.`);

    slide.addShape('rect', {
      x: 0.5,
      y: 1.15,
      w: 9.0,
      h: 2.35,
      fill: { color: pal.cardBg },
      line: { color: pal.border, width: 1 },
    });
    slide.addText(riskText, {
      x: 0.72,
      y: 1.32,
      w: 8.56,
      h: 2.0,
      fontSize: 12.5,
      color: pal.fg,
      valign: 'top',
    });
  }

  const safeFile =
    effectiveTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '_').slice(0, 48) ||
    'Maestro_Presentation';
  const fileName = `${safeFile}.pptx`;
  await pptx.writeFile({ fileName });
  return fileName;
}
