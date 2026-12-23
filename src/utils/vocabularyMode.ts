import { useEffect, useState } from 'react';
import type { LangCode } from '../types/maestro';

export type VocabularyMode = 'simple' | 'technical';

export const MAESTRO_VOCAB_MODE_KEY = 'maestro_vocab_mode_v1';
const VOCAB_EVENT = 'maestro:vocab-mode-change';

export function loadVocabularyMode(): VocabularyMode {
  try {
    const raw = localStorage.getItem(MAESTRO_VOCAB_MODE_KEY);
    if (raw === 'technical' || raw === 'simple') return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'simple';
}

export function saveVocabularyMode(mode: VocabularyMode): void {
  try {
    localStorage.setItem(MAESTRO_VOCAB_MODE_KEY, mode);
  } catch {
    // Ignore storage write errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(VOCAB_EVENT, { detail: mode }));
  }
}

export function useVocabularyMode(): {
  vocabMode: VocabularyMode;
  isSimple: boolean;
  setVocabMode: (mode: VocabularyMode) => void;
} {
  const [vocabMode, setState] = useState<VocabularyMode>(() =>
    typeof window !== 'undefined' ? loadVocabularyMode() : 'simple'
  );

  useEffect(() => {
    const onChange = (evt: Event) => {
      const next = (evt as CustomEvent<VocabularyMode>).detail;
      if (next === 'simple' || next === 'technical') {
        setState(next);
      } else {
        setState(loadVocabularyMode());
      }
    };
    const onStorage = (evt: StorageEvent) => {
      if (evt.key === MAESTRO_VOCAB_MODE_KEY) {
        setState(loadVocabularyMode());
      }
    };
    window.addEventListener(VOCAB_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(VOCAB_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setVocabMode = (mode: VocabularyMode) => {
    setState(mode);
    saveVocabularyMode(mode);
  };

  return {
    vocabMode,
    isSimple: vocabMode === 'simple',
    setVocabMode,
  };
}

export function useIsLightUi(): boolean {
  const read = () =>
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('maestro-light-ui');
  const [isLight, setIsLight] = useState<boolean>(read);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsLight(read());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-appearance', 'data-surface'],
    });
    setIsLight(read());
    return () => observer.disconnect();
  }, []);

  return isLight;
}

export interface ProjectVocabCopy {
  toggleLabel: string;
  simpleBtn: string;
  technicalBtn: string;
  modeHint: string;
  centralLabel: string;
  phasesUnit: string;
  objectiveLabel: string;
  objectiveHelp: string;
  deadlineLabel: string;
  deadlineHelp: string;
  progressTitle: string;
  progressHelp: string;
  exportBriefBtn: string;
  exportBriefTitle: string;
  exportPptxBtn: string;
  exportPptxTitle: string;
  syncPartitionBtn: string;
  syncPartitionTitle: string;
  mozartHelp: string;
  mozartPlaceholder: string;
  mozartTargetNew: string;
  mozartBtn: string;
  bottleneckBtn: string;
  bottleneckHelp: string;
  tabRoadmap: string;
  tabRoadmapHelp: string;
  tabKanban: string;
  tabKanbanHelp: string;
  tabGovernance: string;
  tabGovernanceHelp: string;
  addPhaseBtn: string;
  addMilestoneBtn: string;
  noMilestones: string;
  weightLabel: string;
  weightHelp: string;
  statusTodo: string;
  statusInProgress: string;
  statusDone: string;
  statusBlocked: string;
  risksTitle: string;
  risksHelp: string;
  resourcesTitle: string;
  resourcesHelp: string;
  notesTitle: string;
  notesHelp: string;
  allPhasesFilter: string;
}

const PROJECT_VOCAB_COPY: Record<LangCode, Record<VocabularyMode, ProjectVocabCopy>> = {
  fr: {
    simple: {
      toggleLabel: 'Vocabulaire',
      simpleBtn: 'Simple',
      technicalBtn: 'Technique',
      modeHint:
        'Mode Simple actif : les termes complexes sont remplacés par des mots clairs avec des explications détaillées.',
      centralLabel: 'Cœur du projet',
      phasesUnit: 'grandes étapes',
      objectiveLabel: 'Objectif principal',
      objectiveHelp: 'Décrivez en une phrase ce que vous voulez réussir.',
      deadlineLabel: 'Date limite',
      deadlineHelp: 'Quand le projet doit-il être terminé ?',
      progressTitle: 'Progression totale',
      progressHelp:
        'Pourcentage calculé selon les tâches finies et le poids donné à chaque étape.',
      exportBriefBtn: 'Fiche récap (.md)',
      exportBriefTitle: 'Télécharger un résumé texte clair du projet',
      exportPptxBtn: 'Diaporama (PowerPoint)',
      exportPptxTitle: 'Exporter le projet en présentation PowerPoint',
      syncPartitionBtn: 'Éditeur de documents',
      syncPartitionTitle: 'Ouvrir Partition Studio pour rédiger vos documents',
      mozartHelp:
        'Écrivez une grande idée ou un objectif : Mozart la découpe automatiquement en petites tâches concrètes.',
      mozartPlaceholder:
        'Ex : Lancer un site vitrine, préparer le budget, former l’équipe…',
      mozartTargetNew: 'Créer une nouvelle étape',
      mozartBtn: 'Découper en tâches',
      bottleneckBtn: 'Repérer ce qui bloque',
      bottleneckHelp:
        'Vérifie les tâches en retard, bloquées ou surchargées pour vous aider à prioriser.',
      tabRoadmap: 'Étapes du projet',
      tabRoadmapHelp:
        'Chaque carte correspond à une grande étape (une planète en 3D) et regroupe ses tâches concrètes.',
      tabKanban: 'Tableau de suivi',
      tabKanbanHelp:
        'Classe toutes vos tâches en 4 colonnes (À faire, En cours, Terminé, Bloqué) pour voir où vous en êtes.',
      tabGovernance: 'Risques, équipe & notes',
      tabGovernanceHelp:
        'Notez les imprévus possibles, les personnes impliquées et vos remarques libres.',
      addPhaseBtn: 'Ajouter une étape',
      addMilestoneBtn: 'Ajouter une tâche',
      noMilestones: 'Aucune tâche pour l’instant. Ajoutez la première action concrète ci-dessous.',
      weightLabel: 'Importance',
      weightHelp: 'De 1 (secondaire) à 5 (prioritaire) — ajuste aussi la taille de la planète en 3D.',
      statusTodo: 'À faire',
      statusInProgress: 'En cours',
      statusDone: 'Terminé',
      statusBlocked: 'Bloqué',
      risksTitle: 'Problèmes possibles & solutions',
      risksHelp: 'Anticipez ce qui pourrait retarder le projet et prévoyez comment réagir.',
      resourcesTitle: 'Personnes & moyens prévus',
      resourcesHelp: 'Listez les rôles nécessaires et leur part de temps dédiée.',
      notesTitle: 'Bloc-notes du projet',
      notesHelp: 'Vos idées, décisions ou liens utiles (sauvegardés automatiquement).',
      allPhasesFilter: 'Toutes les étapes',
    },
    technical: {
      toggleLabel: 'Vocabulaire',
      simpleBtn: 'Simple',
      technicalBtn: 'Technique',
      modeHint: '',
      centralLabel: 'Étoile centrale',
      phasesUnit: 'phases',
      objectiveLabel: 'Objectif cible',
      objectiveHelp: '',
      deadlineLabel: 'Échéance',
      deadlineHelp: '',
      progressTitle: 'Avancement pondéré (WBS)',
      progressHelp: '',
      exportBriefBtn: 'Brief .md',
      exportBriefTitle: 'Exporter le brief structuré en Markdown',
      exportPptxBtn: 'PPTX',
      exportPptxTitle: 'Exporter le deck exécutif PPTX',
      syncPartitionBtn: 'Partition Studio',
      syncPartitionTitle: 'Synchroniser avec Partition Studio',
      mozartHelp: '',
      mozartPlaceholder: 'Objectif à décomposer (ex : Préparer la bêta fermée)',
      mozartTargetNew: 'Nouvelle planète (phase)',
      mozartBtn: 'Décomposer (Mozart)',
      bottleneckBtn: 'Goulots & chemin critique',
      bottleneckHelp: '',
      tabRoadmap: 'Planètes & Jalons',
      tabRoadmapHelp: '',
      tabKanban: 'Kanban',
      tabKanbanHelp: '',
      tabGovernance: 'Gouvernance & Risques',
      tabGovernanceHelp: '',
      addPhaseBtn: 'Ajouter une phase',
      addMilestoneBtn: 'Ajouter un jalon',
      noMilestones: 'Aucun jalon rattaché.',
      weightLabel: 'Poids 3D',
      weightHelp: '',
      statusTodo: 'À faire',
      statusInProgress: 'En cours',
      statusDone: 'Terminé',
      statusBlocked: 'Bloqué',
      risksTitle: 'Registre des risques',
      risksHelp: '',
      resourcesTitle: 'Allocation des ressources',
      resourcesHelp: '',
      notesTitle: 'Notes de gouvernance',
      notesHelp: '',
      allPhasesFilter: 'Toutes les phases',
    },
  },
  en: {
    simple: {
      toggleLabel: 'Vocabulary',
      simpleBtn: 'Simple',
      technicalBtn: 'Technical',
      modeHint:
        'Simple mode active: technical terms are replaced with plain language and helpful explanations.',
      centralLabel: 'Project core',
      phasesUnit: 'main steps',
      objectiveLabel: 'Main goal',
      objectiveHelp: 'Describe in one sentence what you want to achieve.',
      deadlineLabel: 'Target date',
      deadlineHelp: 'When should this project be finished?',
      progressTitle: 'Overall progress',
      progressHelp: 'Calculated from completed tasks and the importance given to each step.',
      exportBriefBtn: 'Summary (.md)',
      exportBriefTitle: 'Download a clear text summary of the project',
      exportPptxBtn: 'Slides (PowerPoint)',
      exportPptxTitle: 'Export the project as a PowerPoint presentation',
      syncPartitionBtn: 'Document Editor',
      syncPartitionTitle: 'Open Partition Studio to write project documents',
      mozartHelp: 'Write a big goal below: Mozart will automatically break it into concrete tasks.',
      mozartPlaceholder: 'E.g. Launch a website, prepare the budget, train the team...',
      mozartTargetNew: 'Create a new step',
      mozartBtn: 'Break into tasks',
      bottleneckBtn: 'Spot what blocks progress',
      bottleneckHelp: 'Checks overdue, blocked, or overloaded tasks to help you prioritize.',
      tabRoadmap: 'Project steps',
      tabRoadmapHelp: 'Each card is a major step (a planet in 3D) holding its concrete tasks.',
      tabKanban: 'Progress board',
      tabKanbanHelp: 'Groups all tasks into 4 columns (To do, In progress, Done, Blocked).',
      tabGovernance: 'Risks, team & notes',
      tabGovernanceHelp: 'Track potential issues, people involved, and freeform notes.',
      addPhaseBtn: 'Add a step',
      addMilestoneBtn: 'Add a task',
      noMilestones: 'No tasks yet. Add your first concrete action below.',
      weightLabel: 'Importance',
      weightHelp: 'From 1 (minor) to 5 (critical) — also resizes the planet in 3D.',
      statusTodo: 'To do',
      statusInProgress: 'In progress',
      statusDone: 'Done',
      statusBlocked: 'Blocked',
      risksTitle: 'Possible issues & solutions',
      risksHelp: 'List what could delay the project and how you plan to handle it.',
      resourcesTitle: 'People & resources',
      resourcesHelp: 'List required roles and how much time they can commit.',
      notesTitle: 'Project notebook',
      notesHelp: 'Ideas, decisions, and useful links (saved automatically).',
      allPhasesFilter: 'All steps',
    },
    technical: {
      toggleLabel: 'Vocabulary',
      simpleBtn: 'Simple',
      technicalBtn: 'Technical',
      modeHint: '',
      centralLabel: 'Central star',
      phasesUnit: 'phases',
      objectiveLabel: 'Target objective',
      objectiveHelp: '',
      deadlineLabel: 'Deadline',
      deadlineHelp: '',
      progressTitle: 'Weighted progress (WBS)',
      progressHelp: '',
      exportBriefBtn: 'Brief .md',
      exportBriefTitle: 'Export structured Markdown brief',
      exportPptxBtn: 'PPTX',
      exportPptxTitle: 'Export executive PPTX deck',
      syncPartitionBtn: 'Partition Studio',
      syncPartitionTitle: 'Sync with Partition Studio',
      mozartHelp: '',
      mozartPlaceholder: 'Goal to decompose (e.g. Ship closed beta)',
      mozartTargetNew: 'New planet (phase)',
      mozartBtn: 'Decompose (Mozart)',
      bottleneckBtn: 'Bottlenecks & critical path',
      bottleneckHelp: '',
      tabRoadmap: 'Planets & Milestones',
      tabRoadmapHelp: '',
      tabKanban: 'Kanban',
      tabKanbanHelp: '',
      tabGovernance: 'Governance & Risks',
      tabGovernanceHelp: '',
      addPhaseBtn: 'Add phase',
      addMilestoneBtn: 'Add milestone',
      noMilestones: 'No milestones linked.',
      weightLabel: '3D Weight',
      weightHelp: '',
      statusTodo: 'To do',
      statusInProgress: 'In progress',
      statusDone: 'Done',
      statusBlocked: 'Blocked',
      risksTitle: 'Risk register',
      risksHelp: '',
      resourcesTitle: 'Resource allocation',
      resourcesHelp: '',
      notesTitle: 'Governance notes',
      notesHelp: '',
      allPhasesFilter: 'All phases',
    },
  },
  zh: {
    simple: {
      toggleLabel: '术语模式',
      simpleBtn: '通俗',
      technicalBtn: '专业',
      modeHint: '通俗模式已开启：专业术语已替换为易懂词汇，并附有详细说明。',
      centralLabel: '项目核心',
      phasesUnit: '个主要阶段',
      objectiveLabel: '主要目标',
      objectiveHelp: '用一句话写下这个项目要达成的效果。',
      deadlineLabel: '截止日期',
      deadlineHelp: '计划何时完成这个项目？',
      progressTitle: '总体完成度',
      progressHelp: '根据已完成任务和每个阶段的重要程度自动计算。',
      exportBriefBtn: '项目摘要 (.md)',
      exportBriefTitle: '下载清晰的项目文字摘要',
      exportPptxBtn: '演示文稿 (PPT)',
      exportPptxTitle: '将项目导出为 PowerPoint 演示文稿',
      syncPartitionBtn: '文档编辑器',
      syncPartitionTitle: '打开 Partition Studio 编写项目文档',
      mozartHelp: '输入一个大目标，Mozart 会自动帮你拆解成可执行的具体任务。',
      mozartPlaceholder: '例如：上线官网、准备预算、培训团队…',
      mozartTargetNew: '新建一个阶段',
      mozartBtn: '拆解为任务',
      bottleneckBtn: '检查卡点与阻碍',
      bottleneckHelp: '自动排查逾期、受阻或任务过重的环节，帮你决定优先顺序。',
      tabRoadmap: '项目步骤',
      tabRoadmapHelp: '每张卡片代表一个大阶段（3D 场景中的一颗行星），里面包含具体任务。',
      tabKanban: '进度看板',
      tabKanbanHelp: '按待办、进行中、已完成、受阻四列整理所有任务，进度一目了然。',
      tabGovernance: '风险、人员与笔记',
      tabGovernanceHelp: '记录可能出现的问题、参与人员以及自由备注。',
      addPhaseBtn: '添加阶段',
      addMilestoneBtn: '添加任务',
      noMilestones: '暂时没有任务，请在下方添加第一个具体行动。',
      weightLabel: '重要程度',
      weightHelp: '1（次要）到 5（核心），同时会改变 3D 行星的大小。',
      statusTodo: '待办',
      statusInProgress: '进行中',
      statusDone: '已完成',
      statusBlocked: '受阻',
      risksTitle: '可能的问题与对策',
      risksHelp: '提前列出可能拖慢进度的因素及应对方法。',
      resourcesTitle: '人员与资源安排',
      resourcesHelp: '列出需要的角色及其投入时间比例。',
      notesTitle: '项目笔记本',
      notesHelp: '记录想法、决定或常用链接（自动保存）。',
      allPhasesFilter: '全部阶段',
    },
    technical: {
      toggleLabel: '术语模式',
      simpleBtn: '通俗',
      technicalBtn: '专业',
      modeHint: '',
      centralLabel: '中央恒星',
      phasesUnit: '个阶段',
      objectiveLabel: '目标指标',
      objectiveHelp: '',
      deadlineLabel: '截止日期',
      deadlineHelp: '',
      progressTitle: '加权进度 (WBS)',
      progressHelp: '',
      exportBriefBtn: '简报 .md',
      exportBriefTitle: '导出结构化 Markdown 简报',
      exportPptxBtn: 'PPTX',
      exportPptxTitle: '导出执行层 PPTX 演示稿',
      syncPartitionBtn: 'Partition Studio',
      syncPartitionTitle: '同步至 Partition Studio',
      mozartHelp: '',
      mozartPlaceholder: '待拆解目标（如：筹备封闭测试）',
      mozartTargetNew: '新建行星（阶段）',
      mozartBtn: '拆解 (Mozart)',
      bottleneckBtn: '瓶颈与关键路径',
      bottleneckHelp: '',
      tabRoadmap: '行星与里程碑',
      tabRoadmapHelp: '',
      tabKanban: '看板',
      tabKanbanHelp: '',
      tabGovernance: '治理与风险',
      tabGovernanceHelp: '',
      addPhaseBtn: '添加阶段',
      addMilestoneBtn: '添加里程碑',
      noMilestones: '暂无关联里程碑。',
      weightLabel: '3D 权重',
      weightHelp: '',
      statusTodo: '待办',
      statusInProgress: '进行中',
      statusDone: '已完成',
      statusBlocked: '受阻',
      risksTitle: '风险登记册',
      risksHelp: '',
      resourcesTitle: '资源配置',
      resourcesHelp: '',
      notesTitle: '治理笔记',
      notesHelp: '',
      allPhasesFilter: '全部阶段',
    },
  },
};

export function getProjectVocabCopy(
  lang: LangCode,
  mode: VocabularyMode
): ProjectVocabCopy {
  const safeLang: LangCode = lang === 'en' || lang === 'zh' ? lang : 'fr';
  return PROJECT_VOCAB_COPY[safeLang][mode];
}
