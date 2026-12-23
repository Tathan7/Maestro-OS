import type {
  LangCode,
  Pole,
  ProjectData,
  ProjectPlanMeta,
  ProjectResourceItem,
  ProjectRiskItem,
  ProjectTemplateKey,
  ProjectWorkStatus,
  SpatialEdge,
  SubSphere,
} from '../types/maestro';
import {
  extractJsonFromText,
  getActiveAiEngineSummary,
  runSmartAI,
} from './aiProviderConfig';
import { PRESETS, cloneProject } from '../data/presets';

export interface ProjectTemplateBlueprint {
  id: ProjectTemplateKey;
  labelKey: string;
  descKey: string;
  defaultTitle: Record<LangCode, string>;
  defaultObjective: Record<LangCode, string>;
}

export const PROJECT_TEMPLATES: ProjectTemplateBlueprint[] = [
  {
    id: 'software',
    labelKey: 'projet.tpl.software',
    descKey: 'projet.tpl.softwareDesc',
    defaultTitle: {
      fr: 'Plateforme Applicative & Produit Numérique',
      en: 'Software Platform & Digital Product',
      zh: '应用平台与数字产品研发',
    },
    defaultObjective: {
      fr: 'Concevoir, développer, tester et déployer une application fiable avec jalons clairs.',
      en: 'Architect, build, validate, and deploy a reliable software product with clear milestones.',
      zh: '设计、研发、验证并上线具备清晰里程碑的可靠软件产品。',
    },
  },
  {
    id: 'research',
    labelKey: 'projet.tpl.research',
    descKey: 'projet.tpl.researchDesc',
    defaultTitle: {
      fr: 'Mémoire, Thèse & Recherche Appliquée',
      en: 'Thesis, Research & Empirical Study',
      zh: '学术论文与实证研究项目',
    },
    defaultObjective: {
      fr: 'Structurer la revue de littérature, collecter les données, modéliser et soutenir la rédaction.',
      en: 'Structure literature review, collect empirical data, run models, and finalize defense.',
      zh: '梳理文献综述、采集实证数据、构建模型并完成论文定稿。',
    },
  },
  {
    id: 'business',
    labelKey: 'projet.tpl.business',
    descKey: 'projet.tpl.businessDesc',
    defaultTitle: {
      fr: 'Lancement Produit & Plan Stratégique',
      en: 'Product Launch & Business Strategy',
      zh: '产品发布与商业战略计划',
    },
    defaultObjective: {
      fr: 'Valider le positionnement, piloter le budget, coordonner les opérations et lancer sur le marché.',
      en: 'Validate positioning, manage unit economics, coordinate operations, and execute go-to-market.',
      zh: '验证市场定位、管控预算资源、统筹运营并完成商业发布。',
    },
  },
  {
    id: 'custom',
    labelKey: 'projet.tpl.custom',
    descKey: 'projet.tpl.customDesc',
    defaultTitle: {
      fr: 'Projet Stratégique Sur Mesure',
      en: 'Custom Strategic Project',
      zh: '自定义综合战略项目',
    },
    defaultObjective: {
      fr: 'Piloter les phases clés, dépendances, risques et livrables de bout en bout.',
      en: 'Orchestrate key phases, dependencies, risks, and deliverables end-to-end.',
      zh: '端到端统筹核心阶段、依赖关系、风险与最终交付物。',
    },
  },
];

export function computePoleProgress(pole: Pole): number {
  const subs = pole.subSpheres || [];
  if (subs.length === 0) {
    return Math.max(0, Math.min(100, Math.round(pole.progressPct ?? 0)));
  }
  let scoreSum = 0;
  for (const s of subs) {
    const ws = s.workStatus;
    if (ws === 'done' || s.status === 'verified') {
      scoreSum += 100;
    } else if (ws === 'in_progress') {
      scoreSum += 50;
    } else if (ws === 'blocked') {
      scoreSum += 15;
    }
  }
  return Math.round(scoreSum / subs.length);
}

export interface ProjectProgressSnapshot {
  overallPct: number;
  totalTasks: number;
  doneTasks: number;
  inProgressTasks: number;
  blockedTasks: number;
  todoTasks: number;
  poleStats: Array<{
    poleId: string;
    pct: number;
    weight: number;
    done: number;
    total: number;
  }>;
}

export function computeProjectProgress(
  projectData: ProjectData
): ProjectProgressSnapshot {
  const poles = projectData.poles || [];
  let weightedSum = 0;
  let totalWeight = 0;
  let totalTasks = 0;
  let doneTasks = 0;
  let inProgressTasks = 0;
  let blockedTasks = 0;
  let todoTasks = 0;

  const poleStats = poles.map((pole) => {
    const weight = Math.max(1, Math.min(5, Math.round(pole.weight ?? 3)));
    const pct = computePoleProgress(pole);
    weightedSum += pct * weight;
    totalWeight += weight;

    let pDone = 0;
    for (const s of pole.subSpheres || []) {
      totalTasks += 1;
      const ws = resolveSubWorkStatus(s);
      if (ws === 'done') {
        doneTasks += 1;
        pDone += 1;
      } else if (ws === 'in_progress') {
        inProgressTasks += 1;
      } else if (ws === 'blocked') {
        blockedTasks += 1;
      } else {
        todoTasks += 1;
      }
    }
    return {
      poleId: pole.id,
      pct,
      weight,
      done: pDone,
      total: (pole.subSpheres || []).length,
    };
  });

  const overallPct =
    totalWeight > 0 ? Math.round(weightedSum / totalWeight) : 0;

  return {
    overallPct,
    totalTasks,
    doneTasks,
    inProgressTasks,
    blockedTasks,
    todoTasks,
    poleStats,
  };
}

export function resolveSubWorkStatus(sub: SubSphere): ProjectWorkStatus {
  if (sub.workStatus) return sub.workStatus;
  if (sub.status === 'verified') return 'done';
  if (sub.status === 'warning') return 'blocked';
  return 'todo';
}

function buildLocalTemplateBlueprint(params: {
  title: string;
  template: ProjectTemplateKey;
  objective: string;
  deadline: string;
  lang: LangCode;
}): ProjectData {
  const { title, template, objective, deadline, lang } = params;
  const tplMeta =
    PROJECT_TEMPLATES.find((t) => t.id === template) || PROJECT_TEMPLATES[3];
  const cleanTitle = title.trim() || tplMeta.defaultTitle[lang];
  const cleanObjective = objective.trim() || tplMeta.defaultObjective[lang];
  const targetDeadline = deadline.trim() || '2026-12-20';

  if (template === 'software') {
    const poles: Pole[] = [
      {
        id: 'proj_discovery',
        translationKey: 'presetNode.sw_discovery',
        name:
          lang === 'en'
            ? '01. Product Scope & Specs'
            : lang === 'zh'
              ? '01. 产品范围与需求规范'
              : '01. Cadrage & Spécifications',
        role:
          lang === 'en'
            ? 'User flows, requirements, and acceptance criteria'
            : lang === 'zh'
              ? '用户流程、核心需求与验收标准'
              : 'Parcours utilisateurs, cahier des charges et critères d’acceptation',
        weight: 4,
        progressPct: 65,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'sw_1',
            translationKey: 'presetNode.sw_1',
            name: lang === 'en' ? 'Core Feature Scope' : lang === 'zh' ? '核心功能边界' : 'Périmètre Fonctionnel MVP',
            keywords: ['mvp', 'specs', 'scope'],
            source: 'Product Brief',
            url: '',
            status: 'verified',
            workStatus: 'done',
            dueDate: targetDeadline,
            assignee: 'Lead Product',
            notes: cleanObjective,
            file: 'mvp_scope.md',
            rawContent: cleanObjective,
            audit: { passed: true, rows: 1, completeness: 100, issues: [] },
          },
          {
            id: 'sw_2',
            translationKey: 'presetNode.sw_2',
            name: lang === 'en' ? 'UI Wireframes & Flows' : lang === 'zh' ? '界面原型与交互流' : 'Maquettes & Parcours UX',
            keywords: ['ux', 'ui', 'wireframe'],
            source: 'Design System',
            url: '',
            status: 'empty',
            workStatus: 'in_progress',
            dueDate: targetDeadline,
            assignee: 'Design',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'proj_arch',
        translationKey: 'presetNode.sw_arch',
        name:
          lang === 'en'
            ? '02. System Architecture'
            : lang === 'zh'
              ? '02. 系统架构与数据模型'
              : '02. Architecture & Modèle',
        role:
          lang === 'en'
            ? 'API schema, state management, security & infrastructure'
            : lang === 'zh'
              ? '接口规范、状态管理、安全与基础设施'
              : 'Schéma API, modèle de données, sécurité et infrastructure',
        weight: 5,
        progressPct: 35,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'sw_3',
            translationKey: 'presetNode.sw_3',
            name: lang === 'en' ? 'Data Schema & Auth' : lang === 'zh' ? '数据结构与鉴权' : 'Schéma Données & Sécurité',
            keywords: ['schema', 'api', 'auth'],
            source: 'Tech Spec',
            url: '',
            status: 'empty',
            workStatus: 'in_progress',
            dueDate: targetDeadline,
            assignee: 'Architect',
            file: '',
            rawContent: '',
            audit: null,
          },
          {
            id: 'sw_4',
            translationKey: 'presetNode.sw_4',
            name: lang === 'en' ? 'API Endpoints Contract' : lang === 'zh' ? 'API 接口契约' : 'Contrats d’API & Services',
            keywords: ['api', 'rest', 'endpoint'],
            source: 'OpenAPI',
            url: '',
            status: 'empty',
            workStatus: 'todo',
            dueDate: targetDeadline,
            assignee: 'Backend',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'proj_exec',
        translationKey: 'presetNode.sw_exec',
        name:
          lang === 'en'
            ? '03. Engineering Sprints'
            : lang === 'zh'
              ? '03. 核心研发迭代'
              : '03. Développement & Sprints',
        role:
          lang === 'en'
            ? 'Frontend modules, backend logic, and integrations'
            : lang === 'zh'
              ? '前端模块、后端逻辑与服务集成'
              : 'Modules front-end, logique serveur et intégrations',
        weight: 5,
        progressPct: 15,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'sw_5',
            translationKey: 'presetNode.sw_5',
            name: lang === 'en' ? 'Core Engine Build' : lang === 'zh' ? '核心引擎开发' : 'Développement Cœur Applicatif',
            keywords: ['code', 'sprint', 'build'],
            source: 'Repository',
            url: '',
            status: 'empty',
            workStatus: 'todo',
            dueDate: targetDeadline,
            assignee: 'Engineering',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'livrable',
        translationKey: 'presetNode.sw_livrable',
        name:
          lang === 'en'
            ? '04. QA, Security & Release'
            : lang === 'zh'
              ? '04. 质量测试与发布上线'
              : '04. Recette QA & Déploiement',
        role:
          lang === 'en'
            ? 'End-to-end tests, performance checks & launch checklist'
            : lang === 'zh'
              ? '端到端测试、性能校验与发布清单'
              : 'Tests bout-en-bout, audit performance et mise en production',
        weight: 4,
        progressPct: 0,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'sw_6',
            translationKey: 'presetNode.sw_6',
            name: lang === 'en' ? 'Test Suite & Rollout' : lang === 'zh' ? '测试套件与上线验证' : 'Batterie de Tests & Release',
            keywords: ['qa', 'tests', 'deploy'],
            source: 'CI/CD',
            url: '',
            status: 'empty',
            workStatus: 'todo',
            dueDate: targetDeadline,
            assignee: 'QA Lead',
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
    ];
    return assembleProjectData({
      title: cleanTitle,
      template,
      objective: cleanObjective,
      deadline: targetDeadline,
      poles,
      edges: [
        { id: 'e1', fromId: 'proj_discovery', toId: 'proj_arch', kind: 'logical', label: 'Specs → Arch' },
        { id: 'e2', fromId: 'proj_arch', toId: 'proj_exec', kind: 'data', label: 'API → Dev' },
        { id: 'e3', fromId: 'proj_exec', toId: 'livrable', kind: 'logical', label: 'Dev → QA' },
      ],
      lang,
    });
  }

  if (template === 'research') {
    const poles: Pole[] = [
      {
        id: 'proj_lit',
        translationKey: 'presetNode.rs_lit',
        name:
          lang === 'en'
            ? '01. Problem & Literature'
            : lang === 'zh'
              ? '01. 问题定义与文献综述'
              : '01. Problématique & Littérature',
        role:
          lang === 'en'
            ? 'Research question, hypotheses & theoretical framework'
            : lang === 'zh'
              ? '核心研究问题、假设与理论框架'
              : 'Question centrale, hypothèses et cadre théorique',
        weight: 4,
        progressPct: 50,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'rs_1',
            translationKey: 'presetNode.rs_1',
            name: lang === 'en' ? 'Core Hypotheses' : lang === 'zh' ? '核心研究假设' : 'Hypothèses & Cadre Conceptuel',
            keywords: ['hypotheses', 'theory'],
            source: 'Literature Review',
            url: '',
            status: 'verified',
            workStatus: 'done',
            dueDate: targetDeadline,
            assignee: 'Lead Researcher',
            file: 'hypotheses.md',
            rawContent: cleanObjective,
            audit: { passed: true, rows: 1, completeness: 100, issues: [] },
          },
          {
            id: 'rs_2',
            translationKey: 'presetNode.rs_2',
            name: lang === 'en' ? 'Annotated Bibliography' : lang === 'zh' ? '重点参考文献梳理' : 'Synthèse Bibliographique',
            keywords: ['papers', 'citations'],
            source: 'Academic Corpus',
            url: '',
            status: 'empty',
            workStatus: 'in_progress',
            dueDate: targetDeadline,
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'proj_data',
        translationKey: 'presetNode.rs_data',
        name:
          lang === 'en'
            ? '02. Data & Methodology'
            : lang === 'zh'
              ? '02. 数据采集与研究方法'
              : '02. Données & Méthodologie',
        role:
          lang === 'en'
            ? 'Empirical datasets, cleaning & protocol design'
            : lang === 'zh'
              ? '实证数据集整理、清洗与实验设计'
              : 'Collecte empirique, nettoyage et protocole d’analyse',
        weight: 5,
        progressPct: 25,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'rs_3',
            translationKey: 'presetNode.rs_3',
            name: lang === 'en' ? 'Dataset & Variables' : lang === 'zh' ? '样本与变量构建' : 'Jeu de Données & Variables',
            keywords: ['data', 'variables', 'panel'],
            source: 'Dataset',
            url: '',
            status: 'empty',
            workStatus: 'in_progress',
            dueDate: targetDeadline,
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'proj_analysis',
        translationKey: 'presetNode.rs_analysis',
        name:
          lang === 'en'
            ? '03. Models & Results'
            : lang === 'zh'
              ? '03. 实证建模与结果分析'
              : '03. Modélisation & Résultats',
        role:
          lang === 'en'
            ? 'Statistical testing, robustness checks & discussion'
            : lang === 'zh'
              ? '统计检验、稳健性检验与讨论'
              : 'Tests économétriques, robustesse et interprétation',
        weight: 5,
        progressPct: 10,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'rs_4',
            translationKey: 'presetNode.rs_4',
            name: lang === 'en' ? 'Empirical Tests & Charts' : lang === 'zh' ? '模型估计与图表' : 'Estimations & Tests',
            keywords: ['results', 'regression', 'tests'],
            source: 'Quant Lab',
            url: '',
            status: 'empty',
            workStatus: 'todo',
            dueDate: targetDeadline,
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'livrable',
        translationKey: 'presetNode.rs_livrable',
        name:
          lang === 'en'
            ? '04. Writing & Defense'
            : lang === 'zh'
              ? '04. 论文成稿与答辩'
              : '04. Rédaction & Soutenance',
        role:
          lang === 'en'
            ? 'Final manuscript, executive slides & oral defense'
            : lang === 'zh'
              ? '终稿排版、答辩幻灯片与汇报'
              : 'Manuscrit final, support visuel Partition Studio et soutenance',
        weight: 4,
        progressPct: 0,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'rs_5',
            translationKey: 'presetNode.rs_5',
            name: lang === 'en' ? 'Final Manuscript & Slides' : lang === 'zh' ? '定稿与演示文档' : 'Mémoire Final & Slides',
            keywords: ['manuscript', 'defense'],
            source: 'Partition Studio',
            url: '',
            status: 'empty',
            workStatus: 'todo',
            dueDate: targetDeadline,
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
    ];
    return assembleProjectData({
      title: cleanTitle,
      template,
      objective: cleanObjective,
      deadline: targetDeadline,
      poles,
      edges: [
        { id: 'r1', fromId: 'proj_lit', toId: 'proj_data', kind: 'logical', label: 'Cadre → Données' },
        { id: 'r2', fromId: 'proj_data', toId: 'proj_analysis', kind: 'data', label: 'Data → Modèles' },
        { id: 'r3', fromId: 'proj_analysis', toId: 'livrable', kind: 'logical', label: 'Résultats → Rédaction' },
      ],
      lang,
    });
  }

  if (template === 'business') {
    const poles: Pole[] = [
      {
        id: 'proj_market',
        translationKey: 'presetNode.bz_market',
        name:
          lang === 'en'
            ? '01. Market & Positioning'
            : lang === 'zh'
              ? '01. 市场定位与验证'
              : '01. Marché & Positionnement',
        role:
          lang === 'en'
            ? 'Target segments, value proposition & competitive edge'
            : lang === 'zh'
              ? '目标客群、核心价值主张与竞争分析'
              : 'Segments cibles, proposition de valeur et avantage concurrentiel',
        weight: 4,
        progressPct: 60,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'bz_1',
            translationKey: 'presetNode.bz_1',
            name: lang === 'en' ? 'Target ICP & Offer' : lang === 'zh' ? '目标客户画像与产品方案' : 'Cible ICP & Offre',
            keywords: ['icp', 'market', 'offer'],
            source: 'Strategy Brief',
            url: '',
            status: 'verified',
            workStatus: 'done',
            dueDate: targetDeadline,
            file: 'positioning.md',
            rawContent: cleanObjective,
            audit: { passed: true, rows: 1, completeness: 100, issues: [] },
          },
        ],
      },
      {
        id: 'proj_finance',
        translationKey: 'presetNode.bz_finance',
        name:
          lang === 'en'
            ? '02. Unit Economics & Budget'
            : lang === 'zh'
              ? '02. 财务模型与预算'
              : '02. Modèle Économique & Budget',
        role:
          lang === 'en'
            ? 'Pricing, CAC/LTV projections & cash-flow runway'
            : lang === 'zh'
              ? '定价策略、获客成本与现金流规划'
              : 'Grille tarifaire, ROI, marges et enveloppe budgétaire',
        weight: 5,
        progressPct: 30,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'bz_2',
            translationKey: 'presetNode.bz_2',
            name: lang === 'en' ? 'Pricing & P&L Forecast' : lang === 'zh' ? '定价与损益预测' : 'Pricing & Prévisionnel',
            keywords: ['pricing', 'pnl', 'budget'],
            source: 'Finance Sheet',
            url: '',
            status: 'empty',
            workStatus: 'in_progress',
            dueDate: targetDeadline,
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'proj_ops',
        translationKey: 'presetNode.bz_ops',
        name:
          lang === 'en'
            ? '03. Operations & Partners'
            : lang === 'zh'
              ? '03. 运营交付与合作伙伴'
              : '03. Opérations & Partenaires',
        role:
          lang === 'en'
            ? 'Delivery workflow, legal readiness & vendor coordination'
            : lang === 'zh'
              ? '交付链路、合规准备与供应链协调'
              : 'Chaîne de livraison, conformité et coordination opérationnelle',
        weight: 4,
        progressPct: 15,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'bz_3',
            translationKey: 'presetNode.bz_3',
            name: lang === 'en' ? 'Operational Readiness' : lang === 'zh' ? '运营上线准备' : 'Process & Partenariats',
            keywords: ['ops', 'delivery', 'legal'],
            source: 'Ops Playbook',
            url: '',
            status: 'empty',
            workStatus: 'todo',
            dueDate: targetDeadline,
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
      {
        id: 'livrable',
        translationKey: 'presetNode.bz_livrable',
        name:
          lang === 'en'
            ? '04. Go-To-Market Launch'
            : lang === 'zh'
              ? '04. 商业发布与增长'
              : '04. Lancement Commercial',
        role:
          lang === 'en'
            ? 'Campaign execution, sales enablement & KPI tracking'
            : lang === 'zh'
              ? '营销战役执行、销售赋能与指标复盘'
              : 'Plan d’acquisition, kit commercial et suivi des KPIs',
        weight: 5,
        progressPct: 0,
        dueDate: targetDeadline,
        subSpheres: [
          {
            id: 'bz_4',
            translationKey: 'presetNode.bz_4',
            name: lang === 'en' ? 'Launch Campaign & Deck' : lang === 'zh' ? '发布推广与路演材料' : 'Campagne & Pitch Deck',
            keywords: ['gtm', 'launch', 'kpi'],
            source: 'Partition Studio',
            url: '',
            status: 'empty',
            workStatus: 'todo',
            dueDate: targetDeadline,
            file: '',
            rawContent: '',
            audit: null,
          },
        ],
      },
    ];
    return assembleProjectData({
      title: cleanTitle,
      template,
      objective: cleanObjective,
      deadline: targetDeadline,
      poles,
      edges: [
        { id: 'b1', fromId: 'proj_market', toId: 'proj_finance', kind: 'logical', label: 'Offre → Pricing' },
        { id: 'b2', fromId: 'proj_finance', toId: 'proj_ops', kind: 'financial', label: 'Budget → Ops' },
        { id: 'b3', fromId: 'proj_ops', toId: 'livrable', kind: 'logical', label: 'Ops → Launch' },
      ],
      lang,
    });
  }

  // 'custom' template — start from presets.projet and personalize
  const base = cloneProject(PRESETS.projet);
  return assembleProjectData({
    title: cleanTitle,
    template: 'custom',
    objective: cleanObjective,
    deadline: targetDeadline,
    poles: base.poles.map((p) => ({ ...p, dueDate: p.dueDate || targetDeadline })),
    edges: base.edges || [],
    lang,
  });
}

function assembleProjectData(params: {
  title: string;
  template: ProjectTemplateKey;
  objective: string;
  deadline: string;
  poles: Pole[];
  edges: SpatialEdge[];
  lang: LangCode;
  executiveSummary?: string;
  risks?: ProjectRiskItem[];
  resources?: ProjectResourceItem[];
}): ProjectData {
  const {
    title,
    template,
    objective,
    deadline,
    poles,
    edges,
    lang,
    executiveSummary,
    risks,
    resources,
  } = params;

  const defaultRisks: ProjectRiskItem[] =
    risks && risks.length > 0
      ? risks
      : [
          {
            id: 'rk_1',
            label:
              lang === 'en'
                ? 'Scope creep on critical deliverables'
                : lang === 'zh'
                  ? '核心交付范围蔓延风险'
                  : 'Dérive de périmètre sur les livrables critiques',
            severity: 'medium',
            mitigation:
              lang === 'en'
                ? 'Lock weekly milestones and review dependencies before adding tasks.'
                : lang === 'zh'
                  ? '每周锁定关键里程碑并在新增任务前评审依赖关系。'
                  : 'Valider les jalons hebdomadaires et geler le périmètre avant chaque phase.',
          },
          {
            id: 'rk_2',
            label:
              lang === 'en'
                ? 'Bottleneck between interdependent phases'
                : lang === 'zh'
                  ? '跨阶段强依赖导致阻塞'
                  : 'Goulot d’étranglement sur les dépendances inter-planètes',
            severity: 'high',
            mitigation:
              lang === 'en'
                ? 'Run Mozart bottleneck scan and unblock upstream tasks early.'
                : lang === 'zh'
                  ? '使用 Mozart 瓶颈扫描提前清理前置阻塞项。'
                  : 'Exécuter l’analyse Mozart et paralléliser les tâches non bloquantes.',
          },
        ];

  const defaultResources: ProjectResourceItem[] =
    resources && resources.length > 0
      ? resources
      : [
          {
            id: 'res_1',
            role:
              lang === 'en'
                ? 'Project Lead / Architect'
                : lang === 'zh'
                  ? '项目总控 / 架构师'
                  : 'Pilotage & Direction Projet',
            allocation: '40%',
          },
          {
            id: 'res_2',
            role:
              lang === 'en'
                ? 'Execution & Delivery'
                : lang === 'zh'
                  ? '核心执行与交付团队'
                  : 'Production & Exécution',
            allocation: '60%',
          },
        ];

  const summary =
    executiveSummary?.trim() ||
    (lang === 'en'
      ? `Project structured into ${poles.length} adaptive phases aligned toward "${objective.slice(0, 120)}".`
      : lang === 'zh'
        ? `项目已结构化为 ${poles.length} 个自适应阶段星体，聚焦目标：「${objective.slice(0, 80)}」。`
        : `Projet structuré en ${poles.length} planètes adaptatives orientées vers : « ${objective.slice(0, 120)} ».`);

  const projectMeta: ProjectPlanMeta = {
    template,
    objective,
    deadline,
    executiveSummary: summary,
    risks: defaultRisks,
    resources: defaultResources,
    workingNotes: '',
  };

  return {
    title,
    domain: 'Architecture Projet A à Z',
    translationKey: `presetProject.tpl_${template}`,
    workspaceProfile: 'projet',
    projectMeta,
    analysisMode: 'heuristic',
    isComptaMode: false,
    isStudyMode: false,
    poles,
    edges,
  };
}

interface AiGeneratedProjectPayload {
  title?: string;
  executiveSummary?: string;
  poles?: Array<{
    name?: string;
    role?: string;
    weight?: number;
    dueDate?: string;
    subSpheres?: Array<{
      name?: string;
      workStatus?: ProjectWorkStatus;
      dueDate?: string;
      assignee?: string;
      notes?: string;
      keywords?: string[];
    }>;
  }>;
  risks?: Array<{
    label?: string;
    severity?: 'low' | 'medium' | 'high';
    mitigation?: string;
  }>;
  resources?: Array<{
    role?: string;
    allocation?: string;
  }>;
}

export async function generateAdaptiveProjectSystem(params: {
  title: string;
  template: ProjectTemplateKey;
  objective: string;
  deadline: string;
  lang: LangCode;
}): Promise<ProjectData> {
  const localBase = buildLocalTemplateBlueprint(params);
  const summary = getActiveAiEngineSummary(params.lang);

  // If no LLM engine is ready and no objective was customized beyond default, return rich instant local plan
  const hasRealAi = summary.tier !== 'algorithmic';
  if (!hasRealAi || (!params.objective.trim() && !params.title.trim())) {
    return localBase;
  }

  const langLabel =
    params.lang === 'en' ? 'English' : params.lang === 'zh' ? 'Chinese' : 'French';
  const sysPrompt = `You are Mozart, an elite project architect in MAESTRO OS. Respond ONLY with valid JSON (no markdown commentary outside JSON, no emojis). Language: ${langLabel}.`;
  const userPrompt = `Create a tailored planetary project structure for:
Title: "${localBase.title}"
Template: "${params.template}"
Objective / Brief: "${params.objective || localBase.projectMeta?.objective}"
Target Deadline: "${params.deadline || localBase.projectMeta?.deadline}"

Return JSON with this exact shape:
{
  "title": "Concise project title",
  "executiveSummary": "2-sentence executive summary",
  "poles": [
    {
      "name": "01. Phase Name",
      "role": "Short phase mandate",
      "weight": 4,
      "dueDate": "YYYY-MM-DD",
      "subSpheres": [
        {
          "name": "Actionable milestone / deliverable",
          "workStatus": "todo",
          "dueDate": "YYYY-MM-DD",
          "assignee": "Role",
          "notes": "Key criteria",
          "keywords": ["kw1", "kw2"]
        }
      ]
    }
  ],
  "risks": [
    { "label": "Risk description", "severity": "medium", "mitigation": "Concrete mitigation" }
  ],
  "resources": [
    { "role": "Role name", "allocation": "40%" }
  ]
}
Include 4 to 5 phases (poles), each with 2 to 3 concrete subSpheres. Weight must be an integer between 1 and 5.`;

  try {
    const res = await runSmartAI(userPrompt, sysPrompt, {
      jsonMode: true,
      lang: params.lang,
      source: 'planet-gen',
      temperature: 0.35,
      maxTokens: 1600,
    });
    if (res.tier === 'algorithmic' || !res.text.trim()) {
      return localBase;
    }
    const parsed = extractJsonFromText<AiGeneratedProjectPayload>(res.text);
    if (!parsed || !Array.isArray(parsed.poles) || parsed.poles.length === 0) {
      return localBase;
    }

    const mappedPoles: Pole[] = parsed.poles.slice(0, 7).map((p, pIdx) => {
      const poleId = `proj_ai_${pIdx + 1}_${Date.now().toString(36).slice(-3)}`;
      const subs: SubSphere[] = (
        Array.isArray(p.subSpheres) && p.subSpheres.length > 0
          ? p.subSpheres
          : [{ name: `${p.name || `Phase ${pIdx + 1}`} — Jalon 1`, workStatus: 'todo' as const }]
      )
        .slice(0, 6)
        .map((s, sIdx) => {
          const ws: ProjectWorkStatus =
            s.workStatus === 'done' ||
            s.workStatus === 'in_progress' ||
            s.workStatus === 'blocked'
              ? s.workStatus
              : 'todo';
          return {
            id: `${poleId}_s_${sIdx + 1}`,
            name: String(s.name || `Jalon ${sIdx + 1}`).trim(),
            keywords: Array.isArray(s.keywords)
              ? s.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 5)
              : ['projet', 'jalon'],
            source: 'Mozart Plan',
            url: '',
            status: ws === 'done' ? 'verified' : ws === 'blocked' ? 'warning' : 'empty',
            workStatus: ws,
            dueDate: typeof s.dueDate === 'string' && s.dueDate.trim() ? s.dueDate.trim() : params.deadline || '2026-12-20',
            assignee: typeof s.assignee === 'string' ? s.assignee.trim() : '',
            notes: typeof s.notes === 'string' ? s.notes.trim() : '',
            file: '',
            rawContent: typeof s.notes === 'string' ? s.notes.trim() : '',
            audit: null,
          };
        });

      const weight = Math.max(1, Math.min(5, Math.round(Number(p.weight) || 3)));
      const poleObj: Pole = {
        id: poleId,
        name: String(p.name || `0${pIdx + 1}. Phase ${pIdx + 1}`).trim(),
        role: String(p.role || 'Phase stratégique du projet').trim(),
        weight,
        dueDate:
          typeof p.dueDate === 'string' && p.dueDate.trim()
            ? p.dueDate.trim()
            : params.deadline || '2026-12-20',
        subSpheres: subs,
      };
      poleObj.progressPct = computePoleProgress(poleObj);
      return poleObj;
    });

    const mappedEdges: SpatialEdge[] = mappedPoles.slice(0, -1).map((p, idx) => ({
      id: `edge_ai_${idx}`,
      fromId: p.id,
      toId: mappedPoles[idx + 1].id,
      kind: 'logical',
      label: `Phase ${idx + 1} → ${idx + 2}`,
    }));

    const mappedRisks: ProjectRiskItem[] | undefined = Array.isArray(parsed.risks)
      ? parsed.risks
          .filter((r) => r && r.label)
          .slice(0, 6)
          .map((r, idx) => ({
            id: `rk_ai_${idx}`,
            label: String(r.label).trim(),
            severity:
              r.severity === 'high' || r.severity === 'low' ? r.severity : 'medium',
            mitigation: String(r.mitigation || '').trim(),
          }))
      : undefined;

    const mappedResources: ProjectResourceItem[] | undefined = Array.isArray(parsed.resources)
      ? parsed.resources
          .filter((r) => r && r.role)
          .slice(0, 6)
          .map((r, idx) => ({
            id: `res_ai_${idx}`,
            role: String(r.role).trim(),
            allocation: String(r.allocation || '25%').trim(),
          }))
      : undefined;

    const result = assembleProjectData({
      title: String(parsed.title || localBase.title).trim(),
      template: params.template,
      objective: params.objective || localBase.projectMeta?.objective || '',
      deadline: params.deadline || localBase.projectMeta?.deadline || '2026-12-20',
      poles: mappedPoles,
      edges: mappedEdges,
      lang: params.lang,
      executiveSummary: parsed.executiveSummary,
      risks: mappedRisks,
      resources: mappedResources,
    });
    result.analysisMode = 'ai';
    return result;
  } catch {
    return localBase;
  }
}

export async function decomposeGoalWithMozart(params: {
  projectData: ProjectData;
  goalText: string;
  targetPoleIdx: number; // -1 = create a new phase planet
  lang: LangCode;
}): Promise<{ nextProjectData: ProjectData; summary: string; addedCount: number }> {
  const { projectData, goalText, targetPoleIdx, lang } = params;
  const cleanGoal = goalText.trim();
  if (!cleanGoal) {
    return { nextProjectData: projectData, summary: '', addedCount: 0 };
  }

  let tasks: Array<{ name: string; notes: string; assignee?: string; keywords: string[] }> = [];
  let suggestedPhaseName = cleanGoal.slice(0, 46);
  let suggestedPhaseRole =
    lang === 'en'
      ? `Goal breakdown: ${cleanGoal.slice(0, 80)}`
      : lang === 'zh'
        ? `目标拆解：${cleanGoal.slice(0, 50)}`
        : `Déclinaison opérationnelle : ${cleanGoal.slice(0, 80)}`;

  const summary = getActiveAiEngineSummary(lang);
  if (summary.tier !== 'algorithmic') {
    try {
      const langLabel = lang === 'en' ? 'English' : lang === 'zh' ? 'Chinese' : 'French';
      const prompt = `Break down this project goal into 3 to 4 concrete, verifiable sub-tasks in ${langLabel}.
Project: "${projectData.title}"
Goal: "${cleanGoal}"
Return ONLY JSON:
{
  "phaseName": "Concise phase title",
  "phaseRole": "One-sentence phase mandate",
  "tasks": [
    { "name": "Actionable task title", "notes": "Acceptance criteria", "assignee": "Role", "keywords": ["kw1", "kw2"] }
  ]
}`;
      const aiRes = await runSmartAI(
        prompt,
        'You are Mozart, project planner. Output strict JSON only, zero emojis.',
        { jsonMode: true, lang, source: 'copilot', temperature: 0.3, maxTokens: 700 }
      );
      if (aiRes.tier !== 'algorithmic' && aiRes.text.trim()) {
        const parsed = extractJsonFromText<{
          phaseName?: string;
          phaseRole?: string;
          tasks?: Array<{ name?: string; notes?: string; assignee?: string; keywords?: string[] }>;
        }>(aiRes.text);
        if (parsed?.phaseName) suggestedPhaseName = parsed.phaseName.trim();
        if (parsed?.phaseRole) suggestedPhaseRole = parsed.phaseRole.trim();
        if (Array.isArray(parsed?.tasks) && parsed.tasks.length > 0) {
          tasks = parsed.tasks
            .filter((t) => t?.name)
            .slice(0, 5)
            .map((t) => ({
              name: String(t.name).trim(),
              notes: String(t.notes || '').trim(),
              assignee: t.assignee ? String(t.assignee).trim() : '',
              keywords: Array.isArray(t.keywords)
                ? t.keywords.map((k) => String(k).trim()).filter(Boolean)
                : ['jalon'],
            }));
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (tasks.length === 0) {
    // Deterministic crisp decomposition
    const words = cleanGoal
      .split(/[\s,;.:!?/]+/)
      .map((w) => w.trim())
      .filter((w) => w.length > 3)
      .slice(0, 3);
    const kw = words.length > 0 ? words : ['objectif', 'livrable'];
    tasks =
      lang === 'en'
        ? [
            { name: `Scope & criteria — ${cleanGoal.slice(0, 36)}`, notes: 'Define boundaries, inputs, and validation criteria.', keywords: kw },
            { name: `Core execution — ${cleanGoal.slice(0, 36)}`, notes: 'Build primary deliverable and track intermediate checkpoints.', keywords: kw },
            { name: `Verification & handoff — ${cleanGoal.slice(0, 36)}`, notes: 'Review quality, document outcomes, and close milestone.', keywords: kw },
          ]
        : lang === 'zh'
          ? [
              { name: `需求拆解与标准 — ${cleanGoal.slice(0, 18)}`, notes: '明确边界条件与验收标准。', keywords: kw },
              { name: `核心实施推进 — ${cleanGoal.slice(0, 18)}`, notes: '完成核心交付并跟踪关键节点。', keywords: kw },
              { name: `校验与成果交付 — ${cleanGoal.slice(0, 18)}`, notes: '复核质量指标并完成阶段闭环。', keywords: kw },
            ]
          : [
              { name: `Cadrage & critères — ${cleanGoal.slice(0, 36)}`, notes: 'Définir le périmètre exact, les prérequis et les critères de validation.', keywords: kw },
              { name: `Exécution principale — ${cleanGoal.slice(0, 36)}`, notes: 'Produire le livrable central et valider les points intermédiaires.', keywords: kw },
              { name: `Vérification & livraison — ${cleanGoal.slice(0, 36)}`, notes: 'Contrôler la conformité, documenter et clôturer le jalon.', keywords: kw },
            ];
  }

  const next = cloneProject(projectData);
  const stamp = Date.now().toString(36).slice(-4);
  const defaultDeadline = next.projectMeta?.deadline || '2026-12-20';
  const newSubs: SubSphere[] = tasks.map((t, idx) => ({
    id: `moz_${stamp}_${idx}`,
    name: t.name,
    keywords: t.keywords,
    source: 'Mozart Breakdown',
    url: '',
    status: 'empty',
    workStatus: 'todo',
    dueDate: defaultDeadline,
    assignee: t.assignee || '',
    notes: t.notes,
    file: '',
    rawContent: t.notes,
    audit: null,
  }));

  if (targetPoleIdx >= 0 && next.poles[targetPoleIdx]) {
    next.poles[targetPoleIdx].subSpheres.push(...newSubs);
    next.poles[targetPoleIdx].progressPct = computePoleProgress(next.poles[targetPoleIdx]);
  } else {
    const newIndex = next.poles.length + 1;
    const prefix = newIndex < 10 ? `0${newIndex}` : `${newIndex}`;
    const newPole: Pole = {
      id: `pole_${stamp}`,
      name: `${prefix}. ${suggestedPhaseName}`,
      role: suggestedPhaseRole,
      weight: 4,
      progressPct: 0,
      dueDate: defaultDeadline,
      subSpheres: newSubs,
    };
    next.poles.push(newPole);
    if (next.poles.length >= 2) {
      const prevPole = next.poles[next.poles.length - 2];
      next.edges = [
        ...(next.edges || []),
        {
          id: `edge_${stamp}`,
          fromId: prevPole.id,
          toId: newPole.id,
          kind: 'logical',
          label: `${prevPole.name.slice(0, 14)} → ${newPole.name.slice(0, 14)}`,
        },
      ];
    }
  }

  const replySummary =
    lang === 'en'
      ? `Mozart decomposed the goal into ${newSubs.length} actionable milestones.`
      : lang === 'zh'
        ? `Mozart 已将该目标拆解为 ${newSubs.length} 个可执行里程碑。`
        : `Mozart a décomposé l’objectif en ${newSubs.length} jalons actionnables.`;

  return {
    nextProjectData: next,
    summary: replySummary,
    addedCount: newSubs.length,
  };
}

export interface ProjectBottleneckAlert {
  id: string;
  severity: 'high' | 'medium' | 'info';
  title: string;
  detail: string;
  poleIdx?: number;
}

export async function analyzeProjectBottlenecks(
  projectData: ProjectData,
  lang: LangCode
): Promise<{ alerts: ProjectBottleneckAlert[]; recommendation: string }> {
  const alerts: ProjectBottleneckAlert[] = [];
  const poles = projectData.poles || [];
  const todayIso = new Date().toISOString().slice(0, 10);

  poles.forEach((pole, pIdx) => {
    const pct = computePoleProgress(pole);
    const weight = pole.weight ?? 3;
    const blocked = (pole.subSpheres || []).filter(
      (s) => resolveSubWorkStatus(s) === 'blocked'
    );
    const overdue = (pole.subSpheres || []).filter(
      (s) =>
        s.dueDate &&
        s.dueDate < todayIso &&
        resolveSubWorkStatus(s) !== 'done'
    );

    if (blocked.length > 0) {
      alerts.push({
        id: `blk_${pole.id}`,
        severity: 'high',
        poleIdx: pIdx,
        title:
          lang === 'en'
            ? `${pole.name}: ${blocked.length} blocked item(s)`
            : lang === 'zh'
              ? `${pole.name}：存在 ${blocked.length} 项阻塞任务`
              : `${pole.name} : ${blocked.length} élément(s) bloqué(s)`,
        detail: blocked.map((b) => b.name).join(' · '),
      });
    }

    if (overdue.length > 0) {
      alerts.push({
        id: `ovd_${pole.id}`,
        severity: 'high',
        poleIdx: pIdx,
        title:
          lang === 'en'
            ? `${pole.name}: ${overdue.length} overdue milestone(s)`
            : lang === 'zh'
              ? `${pole.name}：存在 ${overdue.length} 项逾期里程碑`
              : `${pole.name} : ${overdue.length} jalon(s) hors délai`,
        detail: overdue.map((o) => `${o.name} (${o.dueDate})`).join(' · '),
      });
    }

    if (weight >= 4 && pct < 30 && (pole.subSpheres || []).length > 0) {
      alerts.push({
        id: `wt_${pole.id}`,
        severity: 'medium',
        poleIdx: pIdx,
        title:
          lang === 'en'
            ? `High-priority phase lagging (${pct}%)`
            : lang === 'zh'
              ? `高权重阶段进度滞后 (${pct}%)`
              : `Phase critique à faible avancement (${pct}%)`,
        detail: `${pole.name} — ${
          lang === 'en'
            ? `importance ${weight}/5`
            : lang === 'zh'
              ? `权重 ${weight}/5`
              : `poids ${weight}/5`
        }`,
      });
    }
  });

  // Check dependency chains where an upstream pole is < 50% while downstream is in progress
  for (const edge of projectData.edges || []) {
    const fromIdx = poles.findIndex((p) => p.id === edge.fromId);
    const toIdx = poles.findIndex((p) => p.id === edge.toId);
    if (fromIdx >= 0 && toIdx >= 0) {
      const fromPct = computePoleProgress(poles[fromIdx]);
      const toPct = computePoleProgress(poles[toIdx]);
      if (fromPct < 40 && toPct > 20) {
        alerts.push({
          id: `dep_${edge.id}`,
          severity: 'medium',
          poleIdx: fromIdx,
          title:
            lang === 'en'
              ? `Upstream dependency gap (${poles[fromIdx].name} → ${poles[toIdx].name})`
              : lang === 'zh'
                ? `前置依赖未就绪 (${poles[fromIdx].name} → ${poles[toIdx].name})`
                : `Dépendance amont fragile (${poles[fromIdx].name} → ${poles[toIdx].name})`,
          detail: `${fromPct}% → ${toPct}%`,
        });
      }
    }
  }

  if (alerts.length === 0) {
    alerts.push({
      id: 'ok_flow',
      severity: 'info',
      title:
        lang === 'en'
          ? 'No critical bottleneck detected'
          : lang === 'zh'
            ? '未检测到关键阻塞瓶颈'
            : 'Aucun goulot critique détecté',
      detail:
        lang === 'en'
          ? 'Phases and dependencies are progressing cleanly.'
          : lang === 'zh'
            ? '各阶段星体与依赖链条运转顺畅。'
            : 'La chaîne de dépendances et les échéances sont équilibrées.',
    });
  }

  let recommendation =
    alerts[0].severity === 'info'
      ? lang === 'en'
        ? 'Keep weekly cadence and verify upcoming phase deliverables.'
        : lang === 'zh'
          ? '保持当前节奏并定期检查下一阶段交付物。'
          : 'Maintenez le rythme actuel et préparez la validation du prochain jalon.'
      : lang === 'en'
        ? `Prioritize unblocking "${alerts[0].title}" before expanding downstream phases.`
        : lang === 'zh'
          ? `建议优先疏通「${alerts[0].title}」，再推进后续阶段。`
          : `Priorisez le déblocage de « ${alerts[0].title} » avant d’accélérer les phases aval.`;

  const aiSummary = getActiveAiEngineSummary(lang);
  if (aiSummary.tier !== 'algorithmic' && alerts[0].severity !== 'info') {
    try {
      const prompt = `Project "${projectData.title}". Detected alerts:\n${alerts
        .map((a) => `- [${a.severity}] ${a.title}: ${a.detail}`)
        .join('\n')}\nGive 2 crisp sentences of actionable advice in ${
        lang === 'en' ? 'English' : lang === 'zh' ? 'Chinese' : 'French'
      }. No emojis.`;
      const res = await runSmartAI(
        prompt,
        'You are Mozart, strategic PMO advisor. Be brief and concrete.',
        { lang, source: 'copilot', temperature: 0.25, maxTokens: 200 }
      );
      if (res.tier !== 'algorithmic' && res.text.trim()) {
        recommendation = res.text.trim();
      }
    } catch {
      // Keep local recommendation
    }
  }

  return { alerts, recommendation };
}

export function mergeProjectPoles(
  projectData: ProjectData,
  sourceIdx: number,
  targetIdx: number
): ProjectData {
  if (
    sourceIdx === targetIdx ||
    !projectData.poles[sourceIdx] ||
    !projectData.poles[targetIdx]
  ) {
    return projectData;
  }
  const next = cloneProject(projectData);
  const source = next.poles[sourceIdx];
  const target = next.poles[targetIdx];

  target.subSpheres = [...target.subSpheres, ...source.subSpheres];
  target.weight = Math.max(target.weight ?? 3, source.weight ?? 3);
  target.progressPct = computePoleProgress(target);
  if (!target.role.includes(source.role)) {
    target.role = `${target.role} · ${source.role}`;
  }

  next.edges = (next.edges || [])
    .map((e) => ({
      ...e,
      fromId: e.fromId === source.id ? target.id : e.fromId,
      toId: e.toId === source.id ? target.id : e.toId,
    }))
    .filter((e) => e.fromId !== e.toId);

  next.poles.splice(sourceIdx, 1);
  return next;
}

export function reorderProjectPoles(
  projectData: ProjectData,
  fromIdx: number,
  toIdx: number
): ProjectData {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= projectData.poles.length ||
    toIdx >= projectData.poles.length
  ) {
    return projectData;
  }
  const next = cloneProject(projectData);
  const [moved] = next.poles.splice(fromIdx, 1);
  next.poles.splice(toIdx, 0, moved);
  return next;
}

export function exportProjectMarkdownBrief(
  projectData: ProjectData,
  lang: LangCode
): string {
  const stats = computeProjectProgress(projectData);
  const meta = projectData.projectMeta;
  const lines: string[] = [
    `# ${projectData.title}`,
    '',
    `- **Progression globale** : ${stats.overallPct}% (${stats.doneTasks}/${stats.totalTasks})`,
    meta?.deadline ? `- **Échéance cible** : ${meta.deadline}` : '',
    meta?.objective ? `- **Objectif** : ${meta.objective}` : '',
    meta?.executiveSummary ? `\n## Synthèse exécutive\n${meta.executiveSummary}` : '',
    '',
    lang === 'en' ? '## Phases & Milestones' : lang === 'zh' ? '## 阶段与里程碑' : '## Phases & Jalons',
  ].filter(Boolean);

  for (const pole of projectData.poles) {
    const pct = computePoleProgress(pole);
    lines.push(`\n### ${pole.name} (${pct}% · Poids ${pole.weight ?? 3}/5)`);
    lines.push(`_${pole.role}_`);
    for (const s of pole.subSpheres) {
      const ws = resolveSubWorkStatus(s);
      const tag = ws === 'done' ? '[x]' : ws === 'in_progress' ? '[~]' : ws === 'blocked' ? '[!]' : '[ ]';
      lines.push(
        `- ${tag} **${s.name}**${s.dueDate ? ` (${s.dueDate})` : ''}${s.assignee ? ` — ${s.assignee}` : ''}`
      );
      if (s.notes) lines.push(`  - ${s.notes}`);
    }
  }

  if (meta?.risks?.length) {
    lines.push('', lang === 'en' ? '## Risks' : lang === 'zh' ? '## 风险矩阵' : '## Matrice des risques');
    for (const r of meta.risks) {
      lines.push(`- **[${r.severity.toUpperCase()}]** ${r.label} — _${r.mitigation}_`);
    }
  }

  if (meta?.workingNotes?.trim()) {
    lines.push('', '## Notes de pilotage', meta.workingNotes.trim());
  }

  return lines.join('\n');
}
