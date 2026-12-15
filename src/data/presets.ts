import type { ComptaState, DocConfig, PresetKey, ProjectData } from '../types/maestro';
import { parseHeuristicPlanToProject } from '../utils/semanticParser';

export const EMPTY_MAESTRO_PROJECT: ProjectData = {
  title: 'Maestro Nu — Univers Vierge',
  domain: 'Architecture modulaire libre',
  isComptaMode: false,
  isStudyMode: false,
  poles: [],
};

export const PRESETS: Record<PresetKey, ProjectData> = {
  compta: {
    title: 'Dossier Comptable, Paie & Clôture Exercice 2026',
    isComptaMode: true,
    isStudyMode: false,
    poles: [
      {
        id: 'gl',
        name: '01. Grand Livre & TVA',
        role: 'Import balance, écritures PCG et déclaration de TVA',
        subSpheres: [
          {
            id: 'c1',
            name: 'Balance Générale / FEC',
            keywords: ['compte', 'debit', 'credit', '70', '60'],
            source: 'Export Comptable (.csv/.pdf)',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
            comptaAction: 'pnl',
          },
          {
            id: 'c2',
            name: 'Journal & Déclaration TVA',
            keywords: ['tva', 'ht', 'ttc'],
            source: 'Calculateur TVA',
            url: '',
            status: 'verified',
            file: 'Prêt à calculer',
            rawContent: '',
            audit: null,
            comptaAction: 'vat',
          },
        ],
      },
      {
        id: 'paie',
        name: '02. Social & Paie',
        role: 'Génération instantanée des bulletins et charges sociales',
        subSpheres: [
          {
            id: 'c3',
            name: 'Fiches de Paie Mensuelles',
            keywords: ['salaire', 'brut', 'net', 'urssaf'],
            source: 'Moteur de Paie',
            url: '',
            status: 'verified',
            file: 'Générateur actif',
            rawContent: '',
            audit: null,
            comptaAction: 'payslip',
          },
          {
            id: 'c4',
            name: 'Tableau des Immobilisations',
            keywords: ['amortissement', 'immo', 'vnc'],
            source: "Plan d'Amortissement",
            url: '',
            status: 'verified',
            file: 'Simulateur actif',
            rawContent: '',
            audit: null,
            comptaAction: 'amort',
          },
        ],
      },
      {
        id: 'etats',
        name: '03. États Financiers',
        role: 'Compte de Résultat (SIG), Bilan et ratios',
        subSpheres: [
          {
            id: 'c5',
            name: 'Compte de Résultat & SIG',
            keywords: ['ca', 'ebe', 'resultat', 'marge'],
            source: 'Compilateur SIG',
            url: '',
            status: 'verified',
            file: 'Prêt à éditer',
            rawContent: '',
            audit: null,
            comptaAction: 'pnl',
          },
          {
            id: 'c6',
            name: 'Bilan & Ratios FR / BFR',
            keywords: ['actif', 'passif', 'bfr', 'tresorerie'],
            source: 'Compilateur Bilan',
            url: '',
            status: 'verified',
            file: 'Prêt à éditer',
            rawContent: '',
            audit: null,
            comptaAction: 'bilan',
          },
        ],
      },
      {
        id: 'livrable',
        name: '04. Livrable',
        role: 'Studio de mise en page exécutive sans prompt',
        subSpheres: [
          {
            id: 'l1',
            name: 'Plaquette Annuelle Client',
            keywords: ['bilan', 'rapport'],
            source: 'Compilateur Exécutif',
            url: '',
            status: 'verified',
            file: 'Prêt à compiler',
            rawContent: '',
            audit: null,
          },
        ],
      },
    ],
  },
  econ: {
    title: 'Étude Gold Price & G7 OFDI (2008–2026)',
    isComptaMode: false,
    poles: [
      {
        id: 'data',
        name: '01. Data',
        role: 'Acquisition et audit qualité des séries primaires',
        subSpheres: [
          {
            id: 'd1',
            name: "Cours de l'Or (LBMA)",
            keywords: ['gold', 'or', 'price', 'date', 'usd'],
            source: 'FRED Gold',
            url: 'https://fred.stlouisfed.org/series/GOLDAMGBD228NLBM',
            status: 'verified',
            file: 'gold_lbma.csv',
            rawContent: 'Date,Gold_USD\n2008-01-01,865.35\n2026-01-01,2740.50',
            audit: { passed: true, rows: 216, completeness: 100, issues: [] },
          },
          {
            id: 'd2',
            name: 'Volatilité VIX',
            keywords: ['vix', 'rate', 'date'],
            source: 'FRED VIXCLS',
            url: 'https://fred.stlouisfed.org/series/VIXCLS',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
          {
            id: 'd3',
            name: 'Flux OFDI G7',
            keywords: ['ofdi', 'fdi', 'g7'],
            source: 'OECD Data',
            url: 'https://data-explorer.oecd.org/',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'analyse',
        name: '02. Analyse',
        role: 'Tests de stationnarité et corrélations structurelles',
        subSpheres: [
          {
            id: 'a1',
            name: 'Tests ADF & PP',
            keywords: ['adf', 'test'],
            source: 'Module Économétrie',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'modele',
        name: '03. Modèle',
        role: 'Estimation VAR et chocs impulsionnels',
        subSpheres: [
          {
            id: 'm1',
            name: 'Spécification VAR',
            keywords: ['var', 'model'],
            source: 'Moteur VAR',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'livrable',
        name: '04. Livrable',
        role: 'Studio de mise en page exécutive sans prompt',
        subSpheres: [
          {
            id: 'l1',
            name: 'Studio Document',
            keywords: ['rapport'],
            source: 'Compilateur Exécutif',
            url: '',
            status: 'verified',
            file: 'Prêt à compiler',
            rawContent: '',
            audit: null,
          },
        ],
      },
    ],
  },
  saas: {
    title: 'Lancement Plateforme SaaS B2B',
    isComptaMode: false,
    poles: [
      {
        id: 'discovery',
        name: '01. Discovery',
        role: 'Validation du besoin et positionnement',
        subSpheres: [
          {
            id: 's1',
            name: 'Interviews Clients',
            keywords: ['client', 'interview', 'pain'],
            source: 'CRM / Notes',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
          {
            id: 's2',
            name: 'Benchmark Concurrents',
            keywords: ['pricing', 'feature', 'market'],
            source: 'Veille Marché',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'build',
        name: '02. Produit & Tech',
        role: 'Architecture logicielle, API et design',
        subSpheres: [
          {
            id: 's3',
            name: 'Spécifications API',
            keywords: ['api', 'schema', 'endpoint'],
            source: 'Repo Git',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
          {
            id: 's4',
            name: 'Design System UI',
            keywords: ['figma', 'ui', 'component'],
            source: 'Design Studio',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'gtm',
        name: '03. Go-To-Market',
        role: 'Acquisition, pricing et métriques de rétention',
        subSpheres: [
          {
            id: 's5',
            name: 'Modèle de Revenus',
            keywords: ['mrr', 'arr', 'churn', 'ltv'],
            source: 'Modèle Financier',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'livrable',
        name: '04. Livrable',
        role: 'Studio de mise en page exécutive sans prompt',
        subSpheres: [
          {
            id: 'l1',
            name: 'Dossier Investisseur',
            keywords: ['deck'],
            source: 'Compilateur Exécutif',
            url: '',
            status: 'verified',
            file: 'Prêt à compiler',
            rawContent: '',
            audit: null,
          },
        ],
      },
    ],
  },
  dev: {
    title: 'Développement & Architecture Code',
    domain: 'Ingénierie Logicielle & Systèmes',
    isComptaMode: false,
    isStudyMode: false,
    poles: [
      {
        id: 'runtime',
        name: '01. Architecture & API',
        role: 'Endpoints, schémas de données et logique métier',
        subSpheres: [
          {
            id: 'dev_api',
            name: 'Spécifications Backend',
            keywords: ['api', 'route', 'schema', 'sql'],
            source: 'Terminal Universel',
            url: '',
            status: 'verified',
            file: 'server.ts',
            rawContent:
              "import express from 'express';\nconst app = express();\napp.get('/api/health', (_req, res) => res.json({ ok: true }));",
            audit: { passed: true, rows: 3, completeness: 100, issues: [] },
          },
          {
            id: 'dev_db',
            name: 'Requêtes & Schémas SQL',
            keywords: ['sql', 'index', 'table'],
            source: 'Terminal Universel',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'scripts',
        name: '02. Scripts & Calculs',
        role: 'Prototypage Python, TypeScript, R et automatisation',
        subSpheres: [
          {
            id: 'dev_py',
            name: 'Pipeline Python / Data',
            keywords: ['python', 'script', 'data'],
            source: 'Terminal Universel',
            url: '',
            status: 'verified',
            file: 'pipeline.py',
            rawContent:
              'def moving_avg(xs, k=3):\n    return [sum(xs[i:i+k])/k for i in range(len(xs)-k+1)]\nprint(moving_avg([10, 14, 18, 22, 26]))',
            audit: { passed: true, rows: 3, completeness: 100, issues: [] },
          },
        ],
      },
      {
        id: 'frontend',
        name: '03. Interface & Modules',
        role: 'Composants React, HTML/CSS et planètes interactives',
        subSpheres: [
          {
            id: 'dev_ui',
            name: 'Sandbox Interface Web',
            keywords: ['react', 'html', 'css', 'ui'],
            source: 'Code Studio',
            url: '',
            status: 'empty',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'livrable',
        name: '04. Livrable',
        role: 'Documentation technique et export suite Orchestra',
        subSpheres: [
          {
            id: 'dev_doc',
            name: 'Dossier Technique',
            keywords: ['readme', 'architecture'],
            source: 'Compilateur Exécutif',
            url: '',
            status: 'verified',
            file: 'Prêt à compiler',
            rawContent: '',
            audit: null,
          },
        ],
      },
    ],
  },
};

export const DEFAULT_COMPTA_STATE: ComptaState = {
  companyName: 'SAS HORIZON CONSEIL',
  fiscalYear: 'Exercice 2026',
  currency: '€',
  salesGoods: 180000,
  salesServices: 420000,
  costGoods: 95000,
  externalCharges: 110000,
  taxesDuties: 14000,
  payrollTotal: 215000,
  depreciation: 28000,
  financialNet: -4500,
  corpTaxRate: 25,

  empName: 'Camille Laurent',
  empRole: 'Responsable Financier',
  empSiret: '894 312 045 00019',
  payPeriod: 'Décembre 2026',
  baseGross: 4200,
  overtimeHours: 8,
  overtimeRate: 25,
  bonusGross: 350,
  benefitInKind: 0,
  pasRate: 7.5,
  empContribRate: 22.0,
  employerContribRate: 42.0,

  vatSalesHT: 85000,
  vatSalesRate: 20,
  vatPurchasesHT: 32000,
  vatPurchasesRate: 20,
  vatCreditPrev: 0,

  fixedAssetsNet: 145000,
  inventoryVal: 38000,
  receivablesClients: 92000,
  cashBank: 115000,
  shareCapital: 50000,
  reservesRetained: 120000,
  financialDebt: 65000,
  payablesSuppliers: 48000,
  taxSocialDebt: 43625,

  assetName: 'Serveurs & Parc Informatique',
  assetValueHT: 24000,
  assetYears: 4,
  assetMethod: 'lineaire',
};

export const DEFAULT_DOC_CONFIG: DocConfig = {
  customTitle: '',
  subtitle: 'Dossier de synthèse & livrable structuré',
  author: 'Direction Financière & Stratégique',
  format: 'Rapport Exécutif',
  tone: 'Institutionnel',
  theme: 'paper',
  includeCover: true,
  includeToc: true,
  sections: {
    execSummary: true,
    financials: true,
    dataAudit: true,
    econometrics: true,
    risks: true,
  },
  customNotes: {
    execNote: '',
    methodologyNote: '',
    risksNote: '',
  },
};

export function fmtMoney(val: number, currency = '€'): string {
  return (
    Number(val || 0).toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }) +
    ' ' +
    currency
  );
}

export function cloneProject(data: ProjectData): ProjectData {
  return JSON.parse(JSON.stringify(data)) as ProjectData;
}

export function parseCustomPlanToProject(
  customTitle: string,
  rawText: string
): ProjectData {
  return parseHeuristicPlanToProject(customTitle, rawText);
}
