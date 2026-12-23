export type LangCode = 'fr' | 'en' | 'zh';
export type ComptaTab =
  | 'close'
  | 'expenses'
  | 'vat'
  | 'pnl'
  | 'payslip'
  | 'bilan'
  | 'amort'
  | 'quant';
export type ViewMode = '3d' | 'classic';
export type PresetKey =
  | 'compta'
  | 'saas'
  | 'econ'
  | 'dev'
  | 'compta_quant'
  | 'code_nu'
  | 'projet';
export type WorkspaceProfile = 'study' | 'compta_quant' | 'code_nu' | 'projet';
export type ProjectTemplateKey = 'software' | 'research' | 'business' | 'custom';
export type SolarDomainKey =
  | 'engineering'
  | 'software'
  | 'finance'
  | 'research'
  | 'event'
  | 'general';
export type MozartPreconfigMode =
  | 'local_deterministic'
  | 'personal_key'
  | 'configured_profile';
export interface MozartPreconfig {
  mode: MozartPreconfigMode;
  autoGenerateOnOpen: boolean;
  updatedAt: string;
}
export type SubSphereStatus = 'empty' | 'verified' | 'warning';
export type ProjectWorkStatus = 'todo' | 'in_progress' | 'done' | 'blocked';
export type CopilotPersonaId = 'nu' | 'project' | 'compta' | 'study';

export type StudyModuleId =
  | 'study_summary'
  | 'study_qcm'
  | 'study_open'
  | 'study_flashcards'
  | 'study_exam'
  | 'study_feynman'
  | 'study_tutor';

export type AdaptiveDifficulty = 'Intermédiaire' | 'Avancé' | 'Expert';

export interface ChapterPerformanceRecord {
  chapterId: string;
  chapterTitle: string;
  subject?: string;
  attempts: number;
  lastScorePct: number;
  avgScorePct: number;
  masteredCount: number;
  weakCount: number;
}

export interface AssessmentHistoryEntry {
  id: string;
  date: string;
  scorePct: number;
  subject?: string;
  chapterId?: string;
  chapterTitle?: string;
  mode: 'qcm' | 'open' | 'flashcards' | 'exam' | 'feynman' | 'general';
}

export interface SubjectLearningBucket {
  subject: string;
  difficulty: AdaptiveDifficulty;
  weakConcepts: string[];
  masteredConcepts: string[];
  chapterStats: Record<string, ChapterPerformanceRecord>;
  assessmentHistory: AssessmentHistoryEntry[];
  totalAssessments: number;
  avgGlobalScorePct: number;
  updatedAt: string;
}

export interface MaestroLearningMemory {
  difficulty: AdaptiveDifficulty;
  weakConcepts: string[];
  masteredConcepts: string[];
  recurringSubjects: string[];
  preferredResponseStyle: string;
  chapterStats: Record<string, ChapterPerformanceRecord>;
  assessmentHistory: AssessmentHistoryEntry[];
  totalAssessments: number;
  avgGlobalScorePct: number;
  subjectMemories?: Record<string, SubjectLearningBucket>;
  updatedAt: string;
}

export type CopilotAction =
  | {
      type: 'create_planets';
      planets: Array<{
        name: string;
        role?: string;
        subSpheres?: string[];
      }>;
    }
  | {
      type: 'add_subsphere';
      poleIndex?: number;
      poleName?: string;
      name: string;
      description?: string;
      keywords?: string[];
    }
  | {
      type: 'rename_pole';
      poleIndex?: number;
      targetName?: string;
      newName: string;
      newRole?: string;
    }
  | {
      type: 'delete_pole';
      poleIndex?: number;
      targetName?: string;
    }
  | {
      type: 'set_compta_mode';
      enabled: boolean;
      openStudio?: boolean;
    }
  | {
      type: 'open_compta';
      tab?: ComptaTab;
    }
  | {
      type: 'set_view_mode';
      mode: ViewMode;
    }
  | {
      type: 'select_pole';
      poleIndex?: number;
      poleName?: string;
    };

export interface MaestroBackupEnvelope {
  schema: 'maestro_dossier_v1' | 'maestro_universe_v2';
  exportedAt: string;
  projectData: ProjectData;
  comptaState?: ComptaState;
  learningMemory?: MaestroLearningMemory;
  aiProfile?: {
    provider: AiProviderId;
    model: string;
    temperature?: number;
  };
}

export interface AuditResult {
  passed: boolean;
  rows: number;
  chars?: number;
  completeness?: number;
  issues: string[];
}

export interface SolarTaskResource {
  title: string;
  type: 'doc' | 'standard' | 'guide' | 'checklist';
  queryOrUrl: string;
}

export interface SolarTaskSheet {
  objective: string;
  deliverable: string;
  steps: string[];
  constraints: string[];
  timeline: string;
  criticalOrder: number;
  domain?: SolarDomainKey;
  resources: SolarTaskResource[];
  completedSteps?: number[];
}

export interface SubSphere {
  id: string;
  name: string;
  translationKey?: string;
  description?: string;
  keywords: string[];
  source: string;
  url: string;
  status: SubSphereStatus;
  workStatus?: ProjectWorkStatus;
  dueDate?: string;
  assignee?: string;
  notes?: string;
  file: string;
  rawContent: string;
  audit: AuditResult | null;
  comptaAction?: ComptaTab;
  studyModule?: StudyModuleId;
  customModule?: CustomSphereModule;
  accentColor?: string;
  taskSheet?: SolarTaskSheet;
  children?: SubSphere[];
}

export interface Pole {
  id: string;
  name: string;
  translationKey?: string;
  role: string;
  weight?: number;
  progressPct?: number;
  dueDate?: string;
  subSpheres: SubSphere[];
  studyModule?: StudyModuleId;
  customModule?: CustomSphereModule;
}

export type SpatialEdgeKind = 'logical' | 'financial' | 'data';

export interface SpatialEdge {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
  kind: SpatialEdgeKind;
  color?: string;
}

export type AiProviderId =
  | 'webllm'
  | 'gemini'
  | 'groq'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'mistral'
  | 'openrouter'
  | 'ollama'
  | 'lmstudio'
  | 'custom';

export interface AiProviderConfig {
  provider: AiProviderId;
  model: string;
  apiKey?: string;
  ollamaUrl?: string;
  lmstudioUrl?: string;
  customBaseUrl?: string;
  temperature?: number;
}

export type CustomModuleCodeMode = 'html' | 'react';

export interface CustomSphereModule {
  id: string;
  name: string;
  themeKey: 'white' | 'red' | 'green' | 'purple';
  accentColor: string;
  mode: CustomModuleCodeMode;
  code: string;
  promptOrigin?: string;
  createdAt: string;
  updatedAt: string;
}

export type StudyColorCategory = 'definition' | 'formula' | 'example' | 'trap';

export interface StudySummaryBlock {
  id: string;
  category: StudyColorCategory;
  title: string;
  content: string;
  chapterId?: string;
  chapterTitle?: string;
  tenSecondTakeaway?: string;
  analogy?: string;
  cornellCue?: string;
  causalChain?: {
    cause: string;
    mechanism: string;
    consequence: string;
  };
}

export interface StudyQcmQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  intuitiveExplanation?: string;
  keyFormulaOrMechanism?: string;
  distractorReasons?: string[];
  conceptTag?: string;
  chapterId?: string;
  chapterTitle?: string;
  difficultyTag?: AdaptiveDifficulty;
}

export interface StudyOpenQuestion {
  id: string;
  question: string;
  expectedConcepts: string[];
  hint?: string;
  chapterId?: string;
  chapterTitle?: string;
  difficultyTag?: AdaptiveDifficulty;
}

export interface StudyOpenGrade {
  scoreOutOf20: number;
  strengths: string[];
  gaps: string[];
  idealAnswer: string;
}

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  mastered?: boolean;
  chapterId?: string;
  chapterTitle?: string;
}

export interface StudyExamShortQuestion {
  id: string;
  question: string;
  expectedConcepts: string[];
  chapterId?: string;
  chapterTitle?: string;
}

export interface StudyFeynmanResult {
  clarityScore: number;
  jargonDetected: string[];
  missingLinks: string[];
  limpidVersion: string;
  feedback: string;
}

export type StudyDocType = 'FULL_COURSE' | 'SYLLABUS_OR_SLIDES';

export interface StudyWikiKnowledgeItem {
  topic: string;
  title: string;
  summary: string;
  url?: string;
}

export interface StudyChapter {
  id: string;
  title: string;
  sourceDoc: string;
  sourceExcerpt: string;
  fullLesson: string;
  questionHistory: string[];
  concepts: string[];
}

export interface StudyDataset {
  subject: string;
  activeLang?: LangCode;
  sourceFiles: string[];
  courseText: string;
  generatedCourseContent: string;
  generatedMode: 'ai' | 'local';
  docType: StudyDocType;
  detectedThemes: string[];
  detectedChapters: string[];
  chapters: StudyChapter[];
  normalizedDocs?: Array<{ name: string; format: string; charCount: number }>;
  wikiKnowledge?: StudyWikiKnowledgeItem[];
  summaryBlocks: StudySummaryBlock[];
  qcmQuestions: StudyQcmQuestion[];
  openQuestions: StudyOpenQuestion[];
  flashcards: StudyFlashcard[];
  examQcm: StudyQcmQuestion[];
  examShort: StudyExamShortQuestion[];
  feynmanConcepts: Array<{
    id: string;
    title: string;
    context: string;
    chapterId?: string;
    chapterTitle?: string;
  }>;
  savedOpenGrades?: Record<string, StudyOpenGrade>;
  savedFeynmanResults?: Record<string, StudyFeynmanResult>;
}

export interface ProjectRiskItem {
  id: string;
  label: string;
  severity: 'low' | 'medium' | 'high';
  mitigation: string;
}

export interface ProjectResourceItem {
  id: string;
  role: string;
  allocation: string;
}

export interface ProjectPlanMeta {
  template: ProjectTemplateKey;
  objective: string;
  deadline: string;
  executiveSummary: string;
  risks: ProjectRiskItem[];
  resources: ProjectResourceItem[];
  workingNotes: string;
  domainKey?: SolarDomainKey;
  compiledFrom?: string;
}

export interface ProjectData {
  title: string;
  translationKey?: string;
  domain?: string;
  workspaceProfile?: WorkspaceProfile;
  projectMeta?: ProjectPlanMeta;
  analysisMode?: 'ai' | 'heuristic';
  isComptaMode: boolean;
  isStudyMode?: boolean;
  studyData?: StudyDataset;
  poles: Pole[];
  edges?: SpatialEdge[];
  importedPlanText?: string;
}

export interface SelectionState {
  type: 'control' | 'pole' | 'sub';
  poleIdx: number;
  subIdx: number;
  subPath?: number[];
}

export interface ComptaState {
  companyName: string;
  fiscalYear: string;
  currency: string;
  salesGoods: number;
  salesServices: number;
  costGoods: number;
  externalCharges: number;
  taxesDuties: number;
  payrollTotal: number;
  depreciation: number;
  financialNet: number;
  corpTaxRate: number;

  // Fiche de paie
  empName: string;
  empRole: string;
  empSiret: string;
  payPeriod: string;
  baseGross: number;
  overtimeHours: number;
  overtimeRate: number;
  bonusGross: number;
  benefitInKind: number;
  pasRate: number;
  empContribRate: number;
  employerContribRate: number;

  // TVA & Journal PCG
  vatSalesHT: number;
  vatSalesRate: number;
  vatPurchasesHT: number;
  vatPurchasesRate: number;
  vatCreditPrev: number;

  // Bilan simplifié
  fixedAssetsNet: number;
  inventoryVal: number;
  receivablesClients: number;
  cashBank: number;
  shareCapital: number;
  reservesRetained: number;
  financialDebt: number;
  payablesSuppliers: number;
  taxSocialDebt: number;

  // Immobilisations & Amortissement
  assetName: string;
  assetValueHT: number;
  assetYears: number;
  assetMethod: 'lineaire' | 'degressif';
}

export type DocTheme = 'paper' | 'gallery' | 'astral';

export interface DocConfig {
  customTitle: string;
  subtitle: string;
  author: string;
  format: string;
  tone: string;
  theme: DocTheme;
  includeCover: boolean;
  includeToc: boolean;
  sections: {
    execSummary: boolean;
    financials: boolean;
    dataAudit: boolean;
    econometrics: boolean;
    risks: boolean;
  };
  customNotes: {
    execNote: string;
    methodologyNote: string;
    risksNote: string;
  };
}

export interface StudioLinkInfo {
  id: string;
  path: string;
  updatedAt: string;
}

export interface CopilotMessage {
  id: string;
  sender: 'ai' | 'user' | 'error';
  text: string;
  isAutonomous?: boolean;
  suggestWebGpu?: boolean;
}
