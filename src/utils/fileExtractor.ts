import mammoth from 'mammoth';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';

export interface NormalizedDocument {
  name: string;
  format: string;
  text: string;
  charCount: number;
}

export interface NormalizedCorpus {
  documents: NormalizedDocument[];
  mergedText: string;
  totalChars: number;
}

const MOJIBAKE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/Ã©/g, 'é'],
  [/Ã¨/g, 'è'],
  [/Ãª/g, 'ê'],
  [/Ã«/g, 'ë'],
  [/Ã /g, 'à'],
  [/Ã¢/g, 'â'],
  [/Ã¤/g, 'ä'],
  [/Ã®/g, 'î'],
  [/Ã¯/g, 'ï'],
  [/Ã´/g, 'ô'],
  [/Ã¶/g, 'ö'],
  [/Ã¹/g, 'ù'],
  [/Ã»/g, 'û'],
  [/Ã¼/g, 'ü'],
  [/Ã§/g, 'ç'],
  [/Ã‰/g, 'É'],
  [/Ãˆ/g, 'È'],
  [/ÃŠ/g, 'Ê'],
  [/Ã€/g, 'À'],
  [/Ã‚/g, 'Â'],
  [/Ã‡/g, 'Ç'],
  [/Ã”/g, 'Ô'],
  [/Ã›/g, 'Û'],
  [/Ãœ/g, 'Ü'],
  [/ÃŸ/g, 'ß'],
  [/Å“/g, 'œ'],
  [/Å’/g, 'Œ'],
  [/â€™/g, '’'],
  [/â€˜/g, '‘'],
  [/â€œ/g, '“'],
  [/â€\u009d/g, '”'],
  [/â€“/g, '–'],
  [/â€”/g, '—'],
  [/â€¦/g, '…'],
  [/â‚¬/g, '€'],
  [/Â«/g, '«'],
  [/Â»/g, '»'],
  [/Â°/g, '°'],
  [/Â\u00a0/g, ' '],
  [/Â /g, ' '],
];

export function repairMojibake(raw: string): string {
  let out = raw;
  if (/[ÃÂâÅ]/.test(out)) {
    for (const [pattern, replacement] of MOJIBAKE_REPLACEMENTS) {
      out = out.replace(pattern, replacement);
    }
  }
  return out.replace(/\uFFFD+/g, '');
}

export function decodeBufferSafely(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return '';

  // UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(3));
  }
  // UTF-16LE BOM
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le', { fatal: false }).decode(bytes.subarray(2));
  }
  // UTF-16BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be', { fatal: false }).decode(bytes.subarray(2));
  }

  // Heuristic check for BOM-less UTF-16LE (common in Windows TSV/CSV exports)
  let zeroOdd = 0;
  const sampleLen = Math.min(bytes.length, 400);
  for (let i = 1; i < sampleLen; i += 2) {
    if (bytes[i] === 0) zeroOdd++;
  }
  if (sampleLen >= 16 && zeroOdd > sampleLen * 0.25) {
    return new TextDecoder('utf-16le', { fatal: false }).decode(bytes);
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252', { fatal: false }).decode(bytes);
  }
}

function isReadableTextSegment(chunk: string): boolean {
  const clean = chunk.replace(/\s+/g, ' ').trim();
  if (clean.length < 14) return false;
  if (
    /\b(NSKeyedArchiver|NSObject|NSDictionary|NSArray|NSString|bplist|com\.apple\.|iWork|PowerPoint Document|Current User|Document\.iwa|Helvetica|TimesNewRoman|Calibri|ArialMT|UTF-8|xmlns|schemas\.openxmlformats)\b/i.test(
      clean
    )
  ) {
    return false;
  }
  const letters = (clean.match(/\p{L}/gu) || []).length;
  const digits = (clean.match(/\d/g) || []).length;
  if (letters < 8 || letters / clean.length < 0.5) return false;
  if (digits > letters) return false;

  const hasCjk = /[\u4e00-\u9fff]/.test(clean);
  if (!hasCjk) {
    const words = clean.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w));
    if (words.length < 2) return false;
    const vowels = (clean.match(/[aeiouyàâäéèêëîïôöùûü]/gi) || []).length;
    if (vowels / Math.max(1, letters) < 0.18) return false;
  }
  return true;
}

export function cleanNormalizedText(raw: string): string {
  return repairMojibake(raw)
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/([A-Za-zÀ-ÿ])-\n([A-Za-zÀ-ÿ])/g, '$1$2')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeSheetRows(sheet: XLSX.WorkSheet): string[][] {
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  return rawRows
    .map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : []
    )
    .filter((cells) => cells.some((c) => c.length > 0));
}

function columnIndexToLabel(idx: number): string {
  let n = idx;
  let label = '';
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label;
    n = Math.floor(n / 26) - 1;
  }
  return `Col ${label}`;
}

function extractSheetComments(sheet: XLSX.WorkSheet, sheetName: string): string[] {
  const notes: string[] = [];
  for (const addr of Object.keys(sheet)) {
    if (addr.startsWith('!')) continue;
    const cell = sheet[addr] as XLSX.CellObject | undefined;
    if (cell?.c && Array.isArray(cell.c) && cell.c.length > 0) {
      const commentText = cell.c
        .map((item) => (item.t || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join(' / ');
      if (commentText) {
        notes.push(`${sheetName} > Note ${addr} : ${commentText}`);
      }
    }
  }
  return notes;
}

function formatNormalizedSheet(
  sheetName: string,
  rows: string[][],
  comments: string[] = []
): string {
  if (rows.length === 0 && comments.length === 0) return '';
  const header = rows[0] || [];
  const lines: string[] = [`--- FEUILLE : ${sheetName} ---`];

  if (header.length > 0) {
    const headerSummary = header
      .map((h, idx) => h || columnIndexToLabel(idx))
      .join(' | ');
    lines.push(`En-têtes (${sheetName}) : ${headerSummary}`);
  }

  rows.forEach((cells, rowIdx) => {
    if (rowIdx === 0 && cells.every((c) => c.length > 0)) return;
    const pairs = cells
      .map((val, colIdx) => {
        if (!val) return '';
        const colLabel = header[colIdx] || columnIndexToLabel(colIdx);
        return `[${colLabel} = ${val}]`;
      })
      .filter(Boolean);
    if (pairs.length > 0) {
      lines.push(`${sheetName} > Ligne ${rowIdx + 1} : ${pairs.join(' · ')}`);
    }
  });

  if (comments.length > 0) {
    lines.push(`[Notes de cellules] ${comments.join(' ; ')}`);
  }

  return lines.join('\n');
}

function extractTextRunsFromElement(el: Element): string {
  const tNodes = Array.from(el.getElementsByTagNameNS('*', 't'));
  if (tNodes.length > 0) {
    return tNodes
      .map((n) => n.textContent ?? '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function isInsideTableElement(node: Element): boolean {
  let curr: Element | null = node.parentElement;
  while (curr) {
    if (curr.localName === 'tbl') return true;
    curr = curr.parentElement;
  }
  return false;
}

function extractXmlParagraphLines(xmlString: string, excludeTables = false): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const lines: string[] = [];

  const paragraphs = Array.from(doc.getElementsByTagNameNS('*', 'p'));
  if (paragraphs.length > 0) {
    for (const p of paragraphs) {
      if (excludeTables && isInsideTableElement(p)) continue;
      const line = extractTextRunsFromElement(p);
      if (line.length > 0) {
        lines.push(line);
      }
    }
  }

  if (lines.length === 0 && !excludeTables) {
    const fallbackNodes = Array.from(doc.getElementsByTagNameNS('*', 't'));
    const fallbackText = fallbackNodes
      .map((n) => n.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (fallbackText) lines.push(fallbackText);
  }

  return lines;
}

function extractXmlTables(xmlString: string): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const tables = Array.from(doc.getElementsByTagNameNS('*', 'tbl'));
  const output: string[] = [];

  tables.forEach((tbl, tblIdx) => {
    const trNodes = Array.from(tbl.getElementsByTagNameNS('*', 'tr'));
    const matrix: string[][] = [];
    for (const tr of trNodes) {
      const cells = Array.from(tr.getElementsByTagNameNS('*', 'tc')).map((tc) => {
        const ps = Array.from(tc.getElementsByTagNameNS('*', 'p'));
        if (ps.length > 0) {
          return ps
            .map((p) => extractTextRunsFromElement(p))
            .filter(Boolean)
            .join(' / ');
        }
        return extractTextRunsFromElement(tc);
      });
      if (cells.some((c) => c.length > 0)) {
        matrix.push(cells);
      }
    }
    if (matrix.length === 0) return;

    const headers = matrix[0];
    output.push(`[Tableau ${tblIdx + 1}] Colonnes : ${headers.filter(Boolean).join(' | ')}`);
    matrix.slice(1).forEach((row, rIdx) => {
      const pairs = row
        .map((val, cIdx) => {
          if (!val) return '';
          const h = headers[cIdx] || columnIndexToLabel(cIdx);
          return `[${h} = ${val}]`;
        })
        .filter(Boolean);
      if (pairs.length > 0) {
        output.push(`Tableau ${tblIdx + 1} > Ligne ${rIdx + 2} : ${pairs.join(' · ')}`);
      }
    });
  });

  return output;
}

function extractSmartArtLines(xmlString: string): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const seen = new Set<string>();
  const items: string[] = [];

  const ptNodes = Array.from(doc.getElementsByTagNameNS('*', 'pt'));
  for (const pt of ptNodes) {
    const txt = extractTextRunsFromElement(pt);
    if (txt && !seen.has(txt)) {
      seen.add(txt);
      items.push(txt);
    }
  }

  if (items.length === 0) {
    const tNodes = Array.from(doc.getElementsByTagNameNS('*', 't'));
    for (const t of tNodes) {
      const txt = (t.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (txt && !seen.has(txt)) {
        seen.add(txt);
        items.push(txt);
      }
    }
  }

  return items;
}

function extractChartSummaryLines(xmlString: string): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const lines: string[] = [];

  const titleEl = doc.getElementsByTagNameNS('*', 'title')[0];
  if (titleEl) {
    const chartTitle = extractTextRunsFromElement(titleEl);
    if (chartTitle) lines.push(`[Graphique] Titre : ${chartTitle}`);
  }

  const series = Array.from(doc.getElementsByTagNameNS('*', 'ser'));
  series.forEach((ser, sIdx) => {
    const txEl = ser.getElementsByTagNameNS('*', 'tx')[0];
    const serName = txEl ? extractTextRunsFromElement(txEl) || `Série ${sIdx + 1}` : `Série ${sIdx + 1}`;

    const catEl = ser.getElementsByTagNameNS('*', 'cat')[0];
    const cats = catEl
      ? Array.from(catEl.getElementsByTagNameNS('*', 'v')).map((n) => (n.textContent ?? '').trim())
      : [];

    const valEl = ser.getElementsByTagNameNS('*', 'val')[0] || ser.getElementsByTagNameNS('*', 'yVal')[0];
    const vals = valEl
      ? Array.from(valEl.getElementsByTagNameNS('*', 'v')).map((n) => (n.textContent ?? '').trim())
      : [];

    if (vals.length > 0) {
      const pairs = vals.map((v, i) => (cats[i] ? `${cats[i]} = ${v}` : `#${i + 1} = ${v}`));
      lines.push(`[Graphique · ${serName}] ${pairs.join(' | ')}`);
    } else if (serName) {
      lines.push(`[Graphique · ${serName}]`);
    }
  });

  if (lines.length === 0) {
    const fallback = Array.from(doc.getElementsByTagNameNS('*', 't'))
      .map((n) => (n.textContent ?? '').trim())
      .filter(Boolean);
    if (fallback.length > 0) {
      lines.push(`[Graphique] ${fallback.join(' | ')}`);
    }
  }

  return lines;
}

function resolvePptRelTarget(target: string, defaultPrefix: string): string {
  const cleaned = target.replace(/^(\.\.\/)+/, 'ppt/').replace(/^\/+/, '');
  return cleaned.startsWith('ppt/') ? cleaned : `${defaultPrefix}${cleaned}`;
}

async function extractPptxArchive(zip: JSZip): Promise<string> {
  const slideRegex = /^ppt\/slides\/slide(\d+)\.xml$/i;
  const slideEntries = Object.keys(zip.files)
    .map((path) => {
      const match = slideRegex.exec(path);
      return match ? { path, num: Number(match[1]) } : null;
    })
    .filter((entry): entry is { path: string; num: number } => entry !== null)
    .sort((a, b) => a.num - b.num);

  if (slideEntries.length === 0) {
    return '';
  }

  const consumedDiagrams = new Set<string>();
  const consumedCharts = new Set<string>();
  const sections: string[] = [];

  for (const slide of slideEntries) {
    const xml = await zip.files[slide.path].async('string');
    const rawLines = extractXmlParagraphLines(xml, true);
    const tableLines = extractXmlTables(xml);

    const formattedBody: string[] = [];
    rawLines.forEach((line, idx) => {
      if (idx === 0) {
        formattedBody.push(line);
      } else if (/^[-*•▪◦‣]/.test(line)) {
        formattedBody.push(line);
      } else {
        formattedBody.push(`• ${line}`);
      }
    });

    let notesPath = `ppt/notesSlides/notesSlide${slide.num}.xml`;
    const diagramPaths: string[] = [];
    const chartPaths: string[] = [];

    const relPath = `ppt/slides/_rels/slide${slide.num}.xml.rels`;
    if (zip.files[relPath]) {
      try {
        const relXml = await zip.files[relPath].async('string');
        const relDoc = new DOMParser().parseFromString(relXml, 'application/xml');
        const rels = Array.from(relDoc.getElementsByTagName('Relationship'));
        for (const r of rels) {
          const type = (r.getAttribute('Type') || '').toLowerCase();
          const target = r.getAttribute('Target') || '';
          if (!target) continue;

          if (type.includes('notesslide')) {
            const candidate = resolvePptRelTarget(target, 'ppt/notesSlides/');
            if (zip.files[candidate]) notesPath = candidate;
          } else if (type.includes('diagram') || target.includes('diagrams/data')) {
            const candidate = resolvePptRelTarget(target, 'ppt/diagrams/');
            if (zip.files[candidate] && /diagrams\/data\d*\.xml$/i.test(candidate)) {
              diagramPaths.push(candidate);
            }
          } else if (type.includes('chart') || target.includes('charts/chart')) {
            const candidate = resolvePptRelTarget(target, 'ppt/charts/');
            if (zip.files[candidate] && /charts\/chart\d*\.xml$/i.test(candidate)) {
              chartPaths.push(candidate);
            }
          }
        }
      } catch {
        // Ignore malformed rels
      }
    }

    const smartArtLines: string[] = [];
    for (const dPath of diagramPaths) {
      consumedDiagrams.add(dPath);
      try {
        const dXml = await zip.files[dPath].async('string');
        const items = extractSmartArtLines(dXml);
        if (items.length > 0) {
          smartArtLines.push(`[Diagramme SmartArt] ${items.join(' → ')}`);
        }
      } catch {
        // Ignore broken diagram XML
      }
    }

    const chartLines: string[] = [];
    for (const cPath of chartPaths) {
      consumedCharts.add(cPath);
      try {
        const cXml = await zip.files[cPath].async('string');
        chartLines.push(...extractChartSummaryLines(cXml));
      } catch {
        // Ignore broken chart XML
      }
    }

    let notesLines: string[] = [];
    if (zip.files[notesPath]) {
      try {
        const notesXml = await zip.files[notesPath].async('string');
        notesLines = extractXmlParagraphLines(notesXml).filter((l) => !/^\d+$/.test(l));
      } catch {
        notesLines = [];
      }
    }

    const slideBlock: string[] = [`--- DIAPOSITIVE ${slide.num} ---`];
    if (formattedBody.length > 0) slideBlock.push(formattedBody.join('\n'));
    if (tableLines.length > 0) slideBlock.push(tableLines.join('\n'));
    if (smartArtLines.length > 0) slideBlock.push(smartArtLines.join('\n'));
    if (chartLines.length > 0) slideBlock.push(chartLines.join('\n'));
    if (notesLines.length > 0) {
      slideBlock.push(`[Notes du présentateur] ${notesLines.join(' ')}`);
    }

    if (slideBlock.length > 1) {
      sections.push(slideBlock.join('\n'));
    }
  }

  // Catch any SmartArt diagrams or charts not explicitly linked via slide rels
  const extraDiagrams = Object.keys(zip.files)
    .filter((p) => /^ppt\/diagrams\/data\d+\.xml$/i.test(p) && !consumedDiagrams.has(p))
    .sort();
  for (const dPath of extraDiagrams) {
    try {
      const dXml = await zip.files[dPath].async('string');
      const items = extractSmartArtLines(dXml);
      if (items.length > 0) {
        sections.push(`[Diagramme SmartArt] ${items.join(' → ')}`);
      }
    } catch {
      // Ignore
    }
  }

  const extraCharts = Object.keys(zip.files)
    .filter((p) => /^ppt\/charts\/chart\d+\.xml$/i.test(p) && !consumedCharts.has(p))
    .sort();
  for (const cPath of extraCharts) {
    try {
      const cXml = await zip.files[cPath].async('string');
      const items = extractChartSummaryLines(cXml);
      if (items.length > 0) {
        sections.push(items.join('\n'));
      }
    } catch {
      // Ignore
    }
  }

  return cleanNormalizedText(sections.join('\n\n'));
}

export async function extractTextFromAnyFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.pptx')) {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    return extractPptxArchive(zip);
  }

  if (name.endsWith('.ppt')) {
    const arrayBuffer = await file.arrayBuffer();
    try {
      const zip = await JSZip.loadAsync(arrayBuffer);
      if (Object.keys(zip.files).some((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))) {
        return extractPptxArchive(zip);
      }
    } catch {
      // Binary OLE2 .ppt file — extract readable text segments
    }

    const bytes = new Uint8Array(arrayBuffer);
    const utf16Text = new TextDecoder('utf-16le', { fatal: false }).decode(bytes);
    const utf8Text = decodeBufferSafely(arrayBuffer);
    const chunks = new Set<string>();
    const extractMatches = (raw: string) => {
      const matches = raw.match(
        /[A-Za-zÀ-ÿ0-9\u4e00-\u9fff][A-Za-zÀ-ÿ0-9\u4e00-\u9fff\s.,;:'"!?()\-/%]{12,}/g
      );
      if (matches) {
        for (const m of matches) {
          const clean = m.replace(/\s+/g, ' ').trim();
          if (isReadableTextSegment(clean)) {
            chunks.add(clean);
          }
        }
      }
    };
    extractMatches(utf16Text);
    extractMatches(utf8Text);

    return cleanNormalizedText(Array.from(chunks).join('\n'));
  }

  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer, { type: 'array' });
    const sections: string[] = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const rows = normalizeSheetRows(sheet);
      const comments = extractSheetComments(sheet, sheetName);
      const formatted = formatNormalizedSheet(sheetName, rows, comments);
      if (formatted) sections.push(formatted);
    }

    return cleanNormalizedText(sections.join('\n\n'));
  }

  if (name.endsWith('.csv')) {
    const arrayBuffer = await file.arrayBuffer();
    const rawCsv = repairMojibake(decodeBufferSafely(arrayBuffer));
    const wb = XLSX.read(rawCsv, { type: 'string' });
    const sheetName = wb.SheetNames[0] || file.name.replace(/\.csv$/i, '');
    const sheet = wb.Sheets[sheetName];
    if (sheet) {
      const rows = normalizeSheetRows(sheet);
      const formatted = formatNormalizedSheet(sheetName, rows);
      if (formatted) return cleanNormalizedText(formatted);
    }
    return cleanNormalizedText(rawCsv);
  }

  if (name.endsWith('.pdf')) {
    const [pdfjsLib, workerMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    if (pdfjsLib.GlobalWorkerOptions && workerMod?.default) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
    }
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (pageText) {
        pages.push(`--- PAGE ${i} ---\n${pageText}`);
      }
    }
    return cleanNormalizedText(pages.join('\n\n'));
  }

  if (name.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    return cleanNormalizedText(result.value || '');
  }

  if (name.endsWith('.pages')) {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    let extracted = '';
    for (const filename of Object.keys(zip.files)) {
      if (
        filename.endsWith('.xml') ||
        filename.endsWith('.txt') ||
        filename.endsWith('.md')
      ) {
        const raw = await zip.files[filename].async('string');
        const stripped = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (stripped.length > 20) extracted += stripped + '\n\n';
      }
    }
    if (extracted.trim().length < 25) {
      for (const filename of Object.keys(zip.files)) {
        if (filename.endsWith('.iwa')) {
          const buf = await zip.files[filename].async('arraybuffer');
          const rawStr = decodeBufferSafely(buf);
          const readableChunks = rawStr.match(
            /[A-Za-zÀ-ÿ0-9\u4e00-\u9fff\s.,;:'"!?()\-/%]{14,}/g
          );
          if (readableChunks) {
            const valid = readableChunks.filter((c) => isReadableTextSegment(c));
            if (valid.length > 0) extracted += valid.join('\n') + '\n';
          }
        }
      }
    }
    return cleanNormalizedText(extracted);
  }

  if (
    name.endsWith('.png') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.webp')
  ) {
    try {
      const tesseractMod = await import('tesseract.js');
      const recognize =
        tesseractMod.recognize || tesseractMod.default?.recognize;
      if (typeof recognize === 'function') {
        const result = await recognize(file, 'fra+eng');
        const ocrText = cleanNormalizedText(result?.data?.text || '');
        if (ocrText.length >= 6) {
          return ocrText;
        }
      }
    } catch {
      // Offline or OCR worker unavailable: return structured file metadata below
    }
    const baseLabel = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
    return `Image importee: ${baseLabel} (${file.type || 'image'}, ${Math.round(file.size / 1024)} KB)`;
  }

  const fallbackBuffer = await file.arrayBuffer();
  return cleanNormalizedText(decodeBufferSafely(fallbackBuffer));
}

function detectDocFormat(fileName: string): string {
  const ext = fileName.split('.').pop()?.toUpperCase() || 'TXT';
  return ext;
}

/**
 * Normalise 100% du contenu de tous les documents fournis sans troncature.
 */
export async function normalizeAllDocuments(
  inputs: Array<File | { name: string; text: string }>
): Promise<NormalizedCorpus> {
  const documents: NormalizedDocument[] = [];

  for (const item of inputs) {
    if (item instanceof File) {
      const text = await extractTextFromAnyFile(item);
      documents.push({
        name: item.name,
        format: detectDocFormat(item.name),
        text,
        charCount: text.length,
      });
    } else {
      const cleaned = cleanNormalizedText(item.text || '');
      documents.push({
        name: item.name,
        format: detectDocFormat(item.name),
        text: cleaned,
        charCount: cleaned.length,
      });
    }
  }

  const mergedText = documents
    .map((doc) => `=== DOCUMENT : ${doc.name} (${doc.format}) ===\n${doc.text}`)
    .join('\n\n')
    .trim();

  const totalChars = documents.reduce((acc, d) => acc + d.charCount, 0);

  return {
    documents,
    mergedText,
    totalChars,
  };
}

export async function extractBalanceRows(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer, { type: 'array' });
    const allRows: string[][] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      allRows.push(...normalizeSheetRows(sheet));
    }
    return allRows;
  }

  const text = repairMojibake(decodeBufferSafely(await file.arrayBuffer()));
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line
        .split(/[;,\t]/)
        .map((cell) => cell.replace(/^"|"$/g, '').trim())
    );
}
