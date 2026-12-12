import type { ComptaTab, LangCode, Pole, ProjectData, SubSphere } from '../types/maestro';
import {
  buildAiRequestHeaders,
  callBrowserOllamaJson,
  isOllamaActive,
  loadAiConfig,
} from './aiProviderConfig';
import { finishAiLog, startAiLog } from './aiTelemetryLog';
import { classifyAiError, formatAiErrorMessage } from './safeJson';

const STOPWORDS = new Set([
  'avec', 'pour', 'dans', 'sans', 'sous', 'vers', 'chez', 'entre', 'dont', 'mais',
  'donc', 'alors', 'ainsi', 'comme', 'etre', 'avoir', 'faire', 'plus', 'moins',
  'tout', 'tous', 'toute', 'toutes', 'cette', 'ceci', 'cela', 'nous', 'vous', 'leur',
  'leurs', 'elle', 'elles', 'sont', 'sera', 'seront', 'etait', 'faut', 'doit', 'peut',
  'afin', 'selon', 'apres', 'avant', 'pendant', 'depuis', 'autre', 'autres', 'meme',
  'aussi', 'tres', 'bien', 'encore', 'chaque', 'quel', 'quelle', 'quels', 'quelles',
  'feuille', 'entetes', 'lignes', 'ligne', 'projet', 'dossier', 'document', 'partie',
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'will', 'have', 'are', 'not',
]);

interface LexicalCluster {
  id: string;
  poleTitle: string;
  role: string;
  domainLabel: string;
  terms: string[];
  comptaAction?: ComptaTab;
}

const LEXICAL_CLUSTERS: LexicalCluster[] = [
  {
    id: 'comptabilite',
    poleTitle: 'Comptabilité, Trésorerie & Fiscalité',
    role: 'Analyse des comptes, TVA, SIG, bilan et obligations fiscales',
    domainLabel: 'Comptabilité & Finance',
    terms: [
      'comptable', 'compta', 'bilan', 'resultat', 'tva', 'ca3', 'fec', 'journal',
      'grand', 'livre', 'balance', 'facture', 'facturation', 'ebe', 'marge',
      'tresorerie', 'bfr', 'frng', 'amortissement', 'immobilisation', 'impot',
      'fiscal', 'fiscale', 'audit', 'creance', 'dette', 'fournisseur', 'client',
      'encaissement', 'decaissement', 'compte', 'debit', 'credit', 'exercice',
    ],
  },
  {
    id: 'social_paie',
    poleTitle: 'Social, RH & Paie',
    role: 'Gestion des bulletins de paie, contrats de travail et charges sociales',
    domainLabel: 'Ressources Humaines & Paie',
    terms: [
      'paie', 'salaire', 'bulletin', 'brut', 'net', 'urssaf', 'cotisation',
      'salariale', 'patronale', 'employe', 'salarie', 'recrutement', 'contrat',
      'travail', 'conge', 'prime', 'heures', 'supplementaires', 'pas', 'social',
      'sociale', 'formation', 'equipe', 'effectif', 'embauche', 'convention',
    ],
    comptaAction: 'payslip',
  },
  {
    id: 'juridique',
    poleTitle: 'Juridique, Contrats & Conformité',
    role: 'Sécurisation contractuelle, statuts, RGPD et obligations réglementaires',
    domainLabel: 'Juridique & Conformité',
    terms: [
      'contrat', 'clause', 'juridique', 'droit', 'loi', 'rgpd', 'conformite',
      'litige', 'statut', 'statuts', 'pactes', 'associes', 'propriete',
      'intellectuelle', 'licence', 'confidentialite', 'nda', 'responsabilite',
      'tribunal', 'arbitrage', 'reglementation', 'autorisation', 'greffe', 'kbis',
      'bail', 'avenant', 'signature', 'obligation', 'penalite', 'garantie',
    ],
  },
  {
    id: 'immobilier',
    poleTitle: 'Foncier, Immobilier & Travaux',
    role: 'Acquisition, diagnostics techniques, urbanisme et pilotage chantier',
    domainLabel: 'Immobilier & Construction',
    terms: [
      'immobilier', 'foncier', 'terrain', 'parcelle', 'permis', 'construire',
      'chantier', 'travaux', 'architecte', 'diagnostique', 'dpe', 'amiante',
      'notaire', 'compromis', 'acte', 'loyer', 'locataire', 'copropriete',
      'surface', 'm2', 'lot', 'promotion', 'renovation', 'maitrise', 'oeuvre',
      'batiment', 'facade', 'urbanisme', 'cadastral', 'hypotheque',
    ],
  },
  {
    id: 'technique',
    poleTitle: 'Architecture Technique & Données',
    role: 'Spécifications logicielles, infrastructure, API, sécurité et base de données',
    domainLabel: 'Développement Logiciel & IT',
    terms: [
      'api', 'backend', 'frontend', 'serveur', 'base', 'donnees', 'sql', 'cloud',
      'architecture', 'logiciel', 'application', 'code', 'securite', 'auth',
      'authentification', 'oauth', 'interface', 'ui', 'ux', 'figma', 'test',
      'deploiement', 'docker', 'serveurs', 'microservice', 'algorithme', 'ia',
      'llm', 'donnee', 'dataset', 'schema', 'endpoint', 'performance', 'bug',
    ],
  },
  {
    id: 'industrie_ops',
    poleTitle: 'Opérations, Production & Supply Chain',
    role: 'Approvisionnement, logistique, qualité industrielle et maintenance',
    domainLabel: 'Industrie & Opérations',
    terms: [
      'production', 'usine', 'atelier', 'machine', 'equipement', 'stock',
      'logistique', 'transport', 'livraison', 'approvisionnement', 'qualite',
      'iso', 'maintenance', 'fournisseur', 'matiere', 'premiere', 'fabrication',
      'chaine', 'inventaire', 'entrepot', 'cadence', 'delai', 'commande', 'colis',
    ],
  },
  {
    id: 'commercial_mkt',
    poleTitle: 'Stratégie, Commercial & Marketing',
    role: 'Positionnement marché, acquisition client, pricing et déploiement commercial',
    domainLabel: 'Stratégie & Marketing',
    terms: [
      'client', 'clients', 'marche', 'concurrence', 'concurrent', 'offre',
      'pricing', 'tarif', 'vente', 'ventes', 'commercial', 'acquisition',
      'marketing', 'campagne', 'seo', 'reseaux', 'marque', 'communication',
      'cible', 'persona', 'chiffre', 'croissance', 'objectif', 'kpi', 'roi',
      'lancement', 'prospection', 'conversion', 'partenariat', 'distribution',
    ],
  },
];

function normalizeTextToken(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function extractTopKeywords(text: string, count = 4): string[] {
  const clean = normalizeTextToken(text).replace(/[^a-z0-9\s]/g, ' ');
  const freq = new Map<string, number>();
  for (const w of clean.split(/\s+/)) {
    if (w.length < 3 || /^\d+$/.test(w) || STOPWORDS.has(w)) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const sorted = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word)
    .slice(0, count);
  while (sorted.length < count) {
    const fallback = ['analyse', 'dossier', 'piece', 'suivi'][sorted.length];
    sorted.push(fallback);
  }
  return sorted;
}

function detectComptaAction(text: string): ComptaTab | undefined {
  const norm = normalizeTextToken(text);
  if (/\b(paie|salaire|bulletin|urssaf|cotisation|salarie)\b/.test(norm)) {
    return 'payslip';
  }
  if (/\b(tva|ca3|deductible|collectee|fec|journal)\b/.test(norm)) {
    return 'vat';
  }
  if (/\b(bilan|actif|passif|frng|bfr|capitaux|tresorerie)\b/.test(norm)) {
    return 'bilan';
  }
  if (/\b(amortissement|immobilisation|vnc|dotation)\b/.test(norm)) {
    return 'amort';
  }
  if (/\b(sig|ebe|compte de resultat|chiffre d'affaires|marge|resultat net)\b/.test(norm)) {
    return 'pnl';
  }
  return undefined;
}

function synthesizeTitle(text: string, fallback: string): string {
  const firstSentence = text.split(/[.\n!?;:]/)[0]?.trim() ?? '';
  if (firstSentence.length >= 6 && firstSentence.length <= 44) {
    return firstSentence;
  }
  if (firstSentence.length > 44) {
    const words = firstSentence.split(/\s+/).slice(0, 6).join(' ');
    return words.length > 42 ? words.slice(0, 40).trim() + '…' : words;
  }
  return fallback;
}

function normalizeParsedPoles(poles: Pole[]): Pole[] {
  return poles;
}

export function parseHeuristicPlanToProject(
  customTitle: string,
  rawText: string
): ProjectData {
  const trimmed = rawText.trim();
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const inferredTitle =
    customTitle.trim() ||
    (lines[0] && !lines[0].startsWith('--- FEUILLE :')
      ? lines[0].replace(/^#+\s*/, '').slice(0, 62)
      : 'Architecture Projet Sur-Mesure');

  // 1. MULTI-SHEET EXCEL DETECTION (`--- FEUILLE : ... ---`)
  if (/^---\s*FEUILLE\s*:/m.test(trimmed)) {
    const sheetBlocks = trimmed
      .split(/^---\s*FEUILLE\s*:\s*(.+?)\s*---\s*$/m)
      .reduce<Array<{ name: string; body: string }>>((acc, part, idx, arr) => {
        if (idx % 2 === 1) {
          acc.push({ name: part.trim(), body: (arr[idx + 1] || '').trim() });
        }
        return acc;
      }, []);

    if (sheetBlocks.length > 0) {
      const poles: Pole[] = sheetBlocks.slice(0, 5).map((sheet, pIdx) => {
        const sheetLines = sheet.body
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const headerLine = sheetLines.find((l) => l.startsWith('En-têtes :'));
        const headers = headerLine
          ? headerLine
              .replace(/^En-têtes\s*:\s*/, '')
              .split('|')
              .map((h) => h.trim())
              .filter(Boolean)
          : [];
        const dataLines = sheetLines.filter((l) => !l.startsWith('En-têtes :'));

        const subSpheres: SubSphere[] = [];
        if (headers.length >= 2) {
          const chunkSize = Math.max(1, Math.ceil(headers.length / 4));
          for (let i = 0; i < headers.length && subSpheres.length < 5; i += chunkSize) {
            const cols = headers.slice(i, i + chunkSize);
            const sampleText = `${sheet.name} ${cols.join(' ')} ${dataLines.slice(0, 6).join(' ')}`;
            subSpheres.push({
              id: `xls_sub_${pIdx}_${subSpheres.length}_${Date.now()}`,
              name: cols.slice(0, 2).join(' & ').slice(0, 42),
              description: `Colonnes Excel analysées : ${cols.join(', ')} (${dataLines.length} lignes)`,
              keywords: extractTopKeywords(sampleText, 4),
              source: `Feuille Excel "${sheet.name}"`,
              url: '',
              status: 'empty',
              file: '',
              rawContent: '',
              audit: null,
              comptaAction: detectComptaAction(sampleText),
            });
          }
        }

        if (subSpheres.length < 2) {
          subSpheres.push({
            id: `xls_all_${pIdx}_${Date.now()}`,
            name: `Données ${sheet.name}`.slice(0, 42),
            description: `Contenu structuré de la feuille "${sheet.name}" (${dataLines.length} entrées)`,
            keywords: extractTopKeywords(`${sheet.name} ${sheet.body}`, 4),
            source: `Feuille Excel "${sheet.name}"`,
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
            comptaAction: detectComptaAction(`${sheet.name} ${sheet.body}`),
          });
        }

        return {
          id: `xls_pole_${pIdx}_${Date.now()}`,
          name: `${String(pIdx + 1).padStart(2, '0')}. ${sheet.name.slice(0, 32)}`,
          role: `Analyse et validation des données de la feuille "${sheet.name}"`,
          subSpheres,
        };
      });

      return {
        title: inferredTitle,
        domain: 'Analyse Classeur Excel',
        analysisMode: 'heuristic',
        isComptaMode: false,
        poles: normalizeParsedPoles(poles),
        importedPlanText: rawText,
      };
    }
  }

  // 2. EXPLICIT MARKDOWN / OUTLINE HEADINGS (`#`, `1.`, `TITRE:`)
  const explicitHeadings = lines.filter(
    (l) =>
      (/^#{1,3}\s+/.test(l) ||
        /^\d+[.)]\s+[A-ZÀ-Ÿ]/.test(l) ||
        /^[A-ZÀ-Ÿ0-9\s\-&]{4,45}:$/.test(l)) &&
      !/^[-*•]\s+/.test(l)
  );

  if (explicitHeadings.length >= 2) {
    const poles: Pole[] = [];
    let currentPole: Pole | null = null;

    lines.forEach((line) => {
      const isHeading =
        (/^#{1,3}\s+/.test(line) ||
          /^\d+[.)]\s+[A-ZÀ-Ÿ]/.test(line) ||
          /^[A-ZÀ-Ÿ0-9\s\-&]{4,45}:$/.test(line)) &&
        !/^[-*•]\s+/.test(line);

      if (isHeading) {
        const cleanName = line
          .replace(/^#+\s*/, '')
          .replace(/^\d+[.)]\s*/, '')
          .replace(/:$/, '')
          .trim();
        if (cleanName.toLowerCase() === inferredTitle.toLowerCase()) return;
        const idx = poles.length + 1;
        currentPole = {
          id: `pole_${idx}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `${String(idx).padStart(2, '0')}. ${cleanName.slice(0, 34)}`,
          role: `Pilotage et livrables du pôle ${cleanName}`,
          subSpheres: [],
        };
        poles.push(currentPole);
      } else {
        const cleanSub = line.replace(/^[-*•\d.)]+\s*/, '').trim();
        if (!cleanSub || cleanSub.length < 3) return;
        if (!currentPole) {
          currentPole = {
            id: `pole_1_${Date.now()}`,
            name: '01. Cadrage & Contexte',
            role: 'Éléments structurants extraits du document',
            subSpheres: [],
          };
          poles.push(currentPole);
        }
        if (currentPole.subSpheres.length < 6) {
          currentPole.subSpheres.push({
            id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: synthesizeTitle(cleanSub, 'Élément du dossier'),
            description: cleanSub,
            keywords: extractTopKeywords(`${currentPole.name} ${cleanSub}`, 4),
            source: 'Pièce justificative ou livrable attendu',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
            comptaAction: detectComptaAction(cleanSub),
          });
        }
      }
    });

    poles.forEach((p) => {
      if (p.subSpheres.length === 0) {
        p.subSpheres.push({
          id: `sub_def_${Math.random().toString(36).slice(2, 6)}`,
          name: `Livrable ${p.name.replace(/^\d+\.\s*/, '')}`.slice(0, 40),
          description: `Documentation complète requise pour ${p.name}`,
          keywords: extractTopKeywords(p.name, 4),
          source: 'Dépôt document',
          url: '',
          status: 'empty',
          file: '',
          rawContent: '',
          audit: null,
          comptaAction: detectComptaAction(p.name),
        });
      }
    });

    if (poles.length >= 2) {
      return {
        title: inferredTitle,
        domain: 'Plan Structuré',
        analysisMode: 'heuristic',
        isComptaMode: false,
        poles: normalizeParsedPoles(poles.slice(0, 6)),
        importedPlanText: rawText,
      };
    }
  }

  // 3. RAW PROSE / PARAGRAPH SEMANTIC CLUSTERING (NO MARKDOWN REQUIRED)
  let segments = trimmed
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 20);

  if (segments.length < 3) {
    // Split dense prose into sentence groups
    const sentences = trimmed
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 15);
    if (sentences.length >= 2) {
      segments = sentences;
    } else if (trimmed.length > 0) {
      segments = [trimmed];
    }
  }

  const bucketMap = new Map<
    string,
    { cluster: LexicalCluster; score: number; items: string[] }
  >();

  for (const seg of segments) {
    const normSeg = normalizeTextToken(seg);
    let bestCluster: LexicalCluster | null = null;
    let bestScore = 0;

    for (const cluster of LEXICAL_CLUSTERS) {
      let score = 0;
      for (const term of cluster.terms) {
        if (normSeg.includes(term)) {
          score += term.length > 6 ? 2 : 1;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestCluster = cluster;
      }
    }

    const chosen: LexicalCluster =
      bestCluster && bestScore > 0
        ? bestCluster
        : {
            id: 'general',
            poleTitle: 'Cadrage Opérationnel & Pilotage',
            role: 'Structuration générale et pièces de référence du projet',
            domainLabel: 'Projet Multidisciplinaire',
            terms: [],
          };

    const existing = bucketMap.get(chosen.id);
    if (existing) {
      existing.score += Math.max(1, bestScore);
      existing.items.push(seg);
    } else {
      bucketMap.set(chosen.id, {
        cluster: chosen,
        score: Math.max(1, bestScore),
        items: [seg],
      });
    }
  }

  const rankedBuckets = Array.from(bucketMap.values()).sort(
    (a, b) => b.score - a.score
  );

  // Ensure at least 3 poles when sufficient text exists by splitting largest bucket if needed
  if (rankedBuckets.length === 1 && rankedBuckets[0].items.length >= 4) {
    const allItems = rankedBuckets[0].items;
    const mid = Math.ceil(allItems.length / 2);
    const secondItems = allItems.splice(mid);
    rankedBuckets.push({
      cluster: {
        id: 'execution_suivi',
        poleTitle: 'Exécution, Contrôle & Suivi',
        role: 'Mise en œuvre, jalons et vérification des livrables',
        domainLabel: rankedBuckets[0].cluster.domainLabel,
        terms: [],
      },
      score: 1,
      items: secondItems,
    });
  }

  const poles: Pole[] = rankedBuckets.slice(0, 5).map((bucket, pIdx) => {
    const subSpheres: SubSphere[] = bucket.items
      .slice(0, 5)
      .map((itemText, sIdx) => ({
        id: `heur_${bucket.cluster.id}_${pIdx}_${sIdx}_${Date.now()}`,
        name: synthesizeTitle(itemText, `Composant ${sIdx + 1}`),
        description: itemText.slice(0, 220),
        keywords: extractTopKeywords(itemText, 4),
        source: 'Document source analysé (heuristique)',
        url: '',
        status: 'empty',
        file: '',
        rawContent: '',
        audit: null,
        comptaAction: detectComptaAction(itemText) ?? bucket.cluster.comptaAction,
      }));

    if (subSpheres.length === 1) {
      subSpheres.push({
        id: `heur_check_${pIdx}_${Date.now()}`,
        name: `Pièces justificatives — ${bucket.cluster.poleTitle.split(',')[0]}`,
        description: `Documents complémentaires et validation pour ${bucket.cluster.poleTitle}`,
        keywords: extractTopKeywords(
          `${bucket.cluster.poleTitle} ${bucket.items[0]}`,
          4
        ),
        source: 'Dépôt document (.pdf, .docx, .xlsx)',
        url: '',
        status: 'empty',
        file: '',
        rawContent: '',
        audit: null,
        comptaAction: bucket.cluster.comptaAction,
      });
    }

    return {
      id: `${bucket.cluster.id}_${pIdx}`,
      name: `${String(pIdx + 1).padStart(2, '0')}. ${bucket.cluster.poleTitle.slice(0, 34)}`,
      role: bucket.cluster.role,
      subSpheres,
    };
  });

  if (poles.length === 0) {
    poles.push({
      id: 'cadrage',
      name: '01. Cadrage & Corpus',
      role: 'Structuration initiale du projet',
      subSpheres: [
        {
          id: 's1',
          name: 'Document Principal',
          description: 'Document source importé pour structuration',
          keywords: ['document', 'projet', 'analyse', 'source'],
          source: 'Fichier source',
          url: '',
          status: 'empty',
          file: '',
          rawContent: trimmed,
          audit: null,
        },
      ],
    });
  }

  return {
    title: inferredTitle,
    domain: rankedBuckets[0]?.cluster.domainLabel || 'Projet Sur-Mesure',
    analysisMode: 'heuristic',
    isComptaMode: false,
    poles: normalizeParsedPoles(poles),
    importedPlanText: rawText,
  };
}

interface GeminiParsedPole {
  name?: string;
  role?: string;
  subSpheres?: Array<{
    name?: string;
    description?: string;
    keywords?: string[];
    comptaAction?: string;
  }>;
}

const VALID_COMPTA_TABS = new Set<ComptaTab>([
  'pnl',
  'payslip',
  'vat',
  'bilan',
  'amort',
]);

export async function analyzeProjectSemantically(
  customTitle: string,
  rawText: string,
  forceOffline = false,
  lang: LangCode = 'fr'
): Promise<{ project: ProjectData; mode: 'ai' | 'heuristic'; warning?: string }> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    const proj = parseHeuristicPlanToProject(customTitle, customTitle);
    return { project: proj, mode: 'heuristic' };
  }

  if (forceOffline) {
    return {
      project: parseHeuristicPlanToProject(customTitle, rawText),
      mode: 'heuristic',
    };
  }

  try {
    let data: {
      available?: boolean;
      reason?: string;
      errorCode?: string;
      error?: string;
      parsed?: {
        projectTitle?: string;
        domain?: string;
        poles?: GeminiParsedPole[];
      };
    };

    if (isOllamaActive()) {
      const targetLanguage =
        lang === 'en' ? 'English' : lang === 'zh' ? '简体中文' : 'Français';
      const ollamaPrompt = [
        `Analyze this project document and structure it into 3 to 6 poles with 2 to 6 subSpheres each.`,
        `Respond strictly in ${targetLanguage}.`,
        `Each subSphere has: name, description, keywords (4 lowercase strings), comptaAction ('pnl'|'payslip'|'vat'|'bilan'|'amort'|'none').`,
        `Return ONLY JSON: {"projectTitle":"...","domain":"...","poles":[...]}`,
        customTitle.trim() ? `Title hint: "${customTitle.trim()}"` : '',
        `Document:\n${trimmed.slice(0, 12000)}`,
      ]
        .filter(Boolean)
        .join('\n\n');
      const parsedOllama = await callBrowserOllamaJson<{
        projectTitle?: string;
        domain?: string;
        poles?: GeminiParsedPole[];
      }>(
        'You are a principal project architect returning strict JSON only.',
        ollamaPrompt
      );
      data = { available: true, parsed: parsedOllama };
    } else {
      const cfg = loadAiConfig();
      const startedAt = performance.now();
      const logId = startAiLog({
        source: 'parser',
        provider: cfg.provider,
        model: cfg.model,
        temperature: cfg.temperature ?? 0.35,
        executionPath: 'server-proxy',
        systemPrompt: `POST /api/parse-project (${lang})`,
        userPrompt: `${customTitle ? `Title: ${customTitle}\n` : ''}${trimmed.slice(0, 2000)}`,
      });
      const resp = await fetch('/api/parse-project', {
        method: 'POST',
        headers: buildAiRequestHeaders(),
        body: JSON.stringify({
          title: customTitle.trim(),
          text: trimmed.slice(0, 15000),
          lang,
        }),
      });

      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as {
          error?: string;
          errorCode?: string;
        };
        const code = classifyAiError(resp.status, errBody.error || errBody.errorCode);
        finishAiLog(logId, {
          status: 'fallback',
          durationMs: Math.round(performance.now() - startedAt),
          errorMessage: errBody.error || `HTTP ${resp.status}`,
          executionPath: 'autonomous-local',
        });
        return {
          project: parseHeuristicPlanToProject(customTitle, rawText),
          mode: 'heuristic',
          warning: formatAiErrorMessage(code, lang),
        };
      }

      data = (await resp.json()) as {
        available?: boolean;
        reason?: string;
        errorCode?: string;
        error?: string;
        parsed?: {
          projectTitle?: string;
          domain?: string;
          poles?: GeminiParsedPole[];
        };
      };
      finishAiLog(logId, {
        status: data.available && data.parsed?.poles?.length ? 'success' : 'fallback',
        rawOutput: JSON.stringify(data.parsed || data).slice(0, 4000),
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: !data.available ? data.error || data.reason : undefined,
        executionPath: data.available ? 'server-proxy' : 'autonomous-local',
      });
    }

    if (!data.available || !data.parsed?.poles?.length) {
      const dataMeta = data as { reason?: string; errorCode?: string; error?: string };
      const fallbackCode = classifyAiError(
        dataMeta.errorCode || dataMeta.reason || dataMeta.error || 'INVALID_JSON'
      );
      return {
        project: parseHeuristicPlanToProject(customTitle, rawText),
        mode: 'heuristic',
        warning: formatAiErrorMessage(fallbackCode, lang),
      };
    }

    const parsedData = data.parsed;

    const mappedPoles: Pole[] = parsedData.poles!.slice(0, 6).map((p, pIdx) => {
      const cleanPoleName = (p.name || `Pôle ${pIdx + 1}`)
        .replace(/^\d+[.)]\s*/, '')
        .trim();
      const isLiv = cleanPoleName.toLowerCase().includes('livrable');

      const subs: SubSphere[] = (p.subSpheres || []).slice(0, 6).map((s, sIdx) => {
        const kws = Array.isArray(s.keywords)
          ? s.keywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean).slice(0, 4)
          : [];
        while (kws.length < 4) {
          kws.push(['dossier', 'document', 'audit', 'projet'][kws.length]);
        }
        const action =
          s.comptaAction && VALID_COMPTA_TABS.has(s.comptaAction as ComptaTab)
            ? (s.comptaAction as ComptaTab)
            : undefined;

        return {
          id: `ai_sub_${pIdx}_${sIdx}_${Date.now()}`,
          name: (s.name || `Tâche ${sIdx + 1}`).slice(0, 48),
          description: (s.description || '').trim(),
          keywords: kws,
          source: s.description?.trim() || 'Dépôt document (.pdf, .docx, .xlsx)',
          url: '',
          status: 'empty',
          file: '',
          rawContent: '',
          audit: null,
          comptaAction: action,
        };
      });

      return {
        id: isLiv ? 'livrable' : `ai_pole_${pIdx}_${Date.now()}`,
        name: `${String(pIdx + 1).padStart(2, '0')}. ${cleanPoleName.slice(0, 34)}`,
        role: (p.role || `Pilotage du pôle ${cleanPoleName}`).trim(),
        subSpheres:
          subs.length > 0
            ? subs
            : [
                {
                  id: `ai_def_${pIdx}_${Date.now()}`,
                  name: `Pièces ${cleanPoleName}`.slice(0, 42),
                  description: `Documents attendus pour ${cleanPoleName}`,
                  keywords: extractTopKeywords(cleanPoleName, 4),
                  source: 'Dépôt document',
                  url: '',
                  status: 'empty',
                  file: '',
                  rawContent: '',
                  audit: null,
                },
              ],
      };
    });

    const finalProject: ProjectData = {
      title:
        customTitle.trim() ||
        parsedData.projectTitle?.trim() ||
        'Architecture Projet IA',
      domain: parsedData.domain || 'Analyse Sémantique IA',
      analysisMode: 'ai',
      isComptaMode: false,
      poles: normalizeParsedPoles(mappedPoles),
      importedPlanText: rawText,
    };

    return { project: finalProject, mode: 'ai' };
  } catch (err) {
    const code = classifyAiError(err);
    return {
      project: parseHeuristicPlanToProject(customTitle, rawText),
      mode: 'heuristic',
      warning: formatAiErrorMessage(code, lang),
    };
  }
}
