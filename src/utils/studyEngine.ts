import type {
  AdaptiveDifficulty,
  LangCode,
  Pole,
  ProjectData,
  StudyChapter,
  StudyColorCategory,
  StudyDataset,
  StudyDocType,
  StudyExamShortQuestion,
  StudyFeynmanResult,
  StudyFlashcard,
  StudyModuleId,
  StudyOpenGrade,
  StudyOpenQuestion,
  StudyQcmQuestion,
  StudySummaryBlock,
  StudyWikiKnowledgeItem,
} from '../types/maestro';
import { getStudyModuleDisplayName } from '../i18n/translations';
import {
  getLmStudioDetectionState,
  getOllamaDetectionState,
  hasUserCloudKey,
  isOllamaActive,
  runSmartAI,
  runSmartAiJson,
  type SmartAiTier,
} from './aiProviderConfig';
import { isWebLlmReady } from './webLlmEngine';
import { repairMojibake } from './fileExtractor';
import {
  buildLearningMemoryPromptContext,
  getScopedLearningMemory,
  registerStudySubject,
  sanitizeMemoryConcept,
} from './learningMemory';

export const STUDY_MODULE_ORDER: StudyModuleId[] = [
  'study_summary',
  'study_qcm',
  'study_open',
  'study_flashcards',
  'study_exam',
  'study_feynman',
  'study_tutor',
];

export interface PreparedKnowledgeBase {
  subject: string;
  docType: StudyDocType;
  detectedThemes: string[];
  chapters: StudyChapter[];
  generatedCourseContent: string;
  generatedMode: 'ai' | 'local';
  wikiKnowledge: StudyWikiKnowledgeItem[];
  normalizedDocs?: Array<{ name: string; format: string; charCount: number }>;
}

export function buildStudyPoles(lang: LangCode): Pole[] {
  return STUDY_MODULE_ORDER.map((moduleId) => {
    const { name, role } = getStudyModuleDisplayName(moduleId, lang);
    return {
      id: moduleId,
      name,
      role,
      studyModule: moduleId,
      subSpheres: [],
    };
  });
}

function normalizeToken(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripSlideNumericPrefix(text: string): string {
  return text
    .replace(/^\[Notes du présentateur\]\s*/i, '')
    .replace(/^\[(?:Tableau|SmartArt|Graphique)\]\s*/i, '')
    .replace(/^#{1,6}\s*/, '')
    .replace(/^[-*•▪◦‣–—]+\s*/, '')
    .replace(
      /^(?:chapitre|chapter|ch\.?|module|section|partie|part|unit[ée]?|le[cç]on|lesson|th[èe]me|topic|titre|diapositive|slide|feuille)\s*[0-9IVXLCDM]*(?:\s*[-–—:./]\s*[0-9IVXLCDM]+)*\s*[:.\-–—]?\s*/i,
      ''
    )
    .replace(/^第[一二三四五六七八九十百0-9]+[章节讲课节]\s*[:：.\-–—]?\s*/, '')
    .replace(/^\d+(?:\s*[-–—./:]\s*\d+)+\s*[:.\-–—]?\s*/, '')
    .replace(/^(?:[IVXLCDM]{1,6}|\d+)\s*[.)\]:\-–—]+\s*/i, '')
    .replace(/^(?:[IVXLCDM]{1,5})\s+(?=\p{L})/u, '')
    .replace(/\b\d+(?:st|nd|rd|th)\s+edition\b/gi, '')
    .replace(/\b(?:copyright|©)\s*\d{4}.*$/i, '')
    .replace(/\b(?:mcgraw[- ]?hill|pearson|wiley|cengage|elsevier|springer|irwin)\b/gi, '')
    .replace(/\s+\d+\s*[-–—]\s*\d+\s*$/, '')
    .replace(/^[\s\-–—:./]+|[\s\-–—:./]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanThemeHeading(line: string): string {
  return stripSlideNumericPrefix(repairMojibake(line));
}

function isConceptualTitle(rawTitle: string): boolean {
  const cleaned = cleanThemeHeading(rawTitle);
  if (!cleaned || cleaned.length < 4) return false;
  if (/^[IVXLCDM0-9\s.\-–—:/]+$/i.test(cleaned)) return false;
  const withoutNoise = cleaned
    .replace(
      /\b(?:slide|diapositive|chapter|chapitre|part|partie|section|module|edition|page|table of contents|sommaire|learning objectives|objectifs|copyright|all rights reserved|overview|summary|introduction|conclusion|questions|merci|fig|figure|table|tableau|mb)\b/gi,
      ''
    )
    .replace(/[^a-zA-ZÀ-ÿ\u4e00-\u9fff]/g, '');
  return withoutNoise.length >= 4;
}

function isNoiseOrTableLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (t.includes('|')) return true;
  if (/^[-=*_]{3,}$/.test(t)) return true;
  if (/^#{1,6}\s/.test(t)) return true;
  if (/^---\s.+\s---$/.test(t) || /^===\s.+\s===$/.test(t)) return true;
  if (/^page\s+\d+$/i.test(t)) return true;
  if (/^\d+\s*[-–—./]\s*\d+$/.test(t)) return true;
  if (/^(?:copyright|©|all rights reserved|\d+(?:st|nd|rd|th)\s+edition)/i.test(t)) return true;
  if (/^\[(?:Notes du présentateur|Tableau|SmartArt|Graphique)\]\s*$/i.test(t)) return true;
  return false;
}

function detectTextLanguage(text: string): LangCode {
  const sample = text.slice(0, 3500);
  const zhCount = (sample.match(/[\u4e00-\u9fff]/g) || []).length;
  if (zhCount >= 4) return 'zh';

  const enMarkers = (
    sample.match(
      /\b(?:the|and|with|from|which|that|when|if|is|are|can|will|may|buyer|seller|holder|contract|option|futures|forward|swap|price|value|rate|risk|profit|loss|stock|index|market|strike|premium|expiration|maturity|underlying|hedging|eliminates|obligates)\b/gi
    ) || []
  ).length;
  const frMarkers = (
    sample.match(
      /\b(?:le|la|les|des|une|dans|pour|avec|qui|que|lorsque|est|sont|peut|acheteur|vendeur|détenteur|contrat|option|taux|prix|valeur|risque|marché|échéance|prime|sous-jacent|couverture|bénéfice|perte)\b/gi
    ) || []
  ).length;

  if (enMarkers > frMarkers + 1) return 'en';
  if (frMarkers >= 2) return 'fr';
  return enMarkers > 0 ? 'en' : 'fr';
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PHRASE_DICT_EN_FR: Array<[string, string]> = [
  ['risk management with financial derivatives', 'gestion des risques par les produits dérivés financiers'],
  ['financial derivatives', 'produits dérivés financiers'],
  ['derivative securities', 'titres dérivés'],
  ['stock index futures', 'contrats à terme sur indices boursiers'],
  ['interest rate swaps', 'swaps de taux d’intérêt'],
  ['interest rate swap', 'swap de taux d’intérêt'],
  ['currency swaps', 'swaps de devises'],
  ['currency swap', 'swap de devises'],
  ['call and put options', 'options d’achat (Call) et de vente (Put)'],
  ['call option', 'option d’achat (Call)'],
  ['put option', 'option de vente (Put)'],
  ['american option', 'option américaine'],
  ['european option', 'option européenne'],
  ['futures contract', 'contrat à terme standardisé (Futures)'],
  ['futures contracts', 'contrats à terme standardisés (Futures)'],
  ['forward contract', 'contrat à terme de gré à gré (Forward)'],
  ['forward contracts', 'contrats à terme de gré à gré (Forward)'],
  ['option contract', 'contrat d’option'],
  ['option premium', 'prime de l’option'],
  ['strike price', 'prix d’exercice'],
  ['exercise price', 'prix d’exercice'],
  ['breakeven point', 'seuil de rentabilité (point mort)'],
  ['break-even point', 'seuil de rentabilité (point mort)'],
  ['break even point', 'seuil de rentabilité (point mort)'],
  ['in the money', 'dans la monnaie (In the money)'],
  ['at the money', 'à la monnaie (At the money)'],
  ['out of the money', 'en dehors de la monnaie (Out of the money)'],
  ['intrinsic value', 'valeur intrinsèque'],
  ['time value', 'valeur temps'],
  ['underlying asset', 'actif sous-jacent'],
  ['notional principal', 'capital notionnel'],
  ['risk-free interest rate', 'taux d’intérêt sans risque'],
  ['risk-free rate', 'taux sans risque'],
  ['time to expiration', 'durée jusqu’à l’échéance'],
  ['expiration date', 'date d’échéance'],
  ['maturity date', 'date de maturité'],
  ['delivery date', 'date de livraison'],
  ['settlement date', 'date de règlement'],
  ['cash settlement', 'règlement en espèces'],
  ['marking to market', 'réévaluation quotidienne au marché (Marking to market)'],
  ['mark to market', 'réévaluation au marché'],
  ['initial margin', 'marge initiale'],
  ['maintenance margin', 'marge de maintien'],
  ['margin call', 'appel de marge'],
  ['counterparty risk', 'risque de contrepartie'],
  ['default risk', 'risque de défaut'],
  ['credit risk', 'risque de crédit'],
  ['basis risk', 'risque de base'],
  ['interest rate risk', 'risque de taux d’intérêt'],
  ['exchange rate risk', 'risque de change'],
  ['price risk', 'risque de prix'],
  ['market risk', 'risque de marché'],
  ['clearinghouse', 'chambre de compensation'],
  ['clearing house', 'chambre de compensation'],
  ['long position', 'position acheteuse (Long)'],
  ['short position', 'position vendeuse (Short)'],
  ['long hedge', 'couverture acheteuse'],
  ['short hedge', 'couverture vendeuse'],
  ['covered call', 'vente d’option d’achat couverte (Covered Call)'],
  ['protective put', 'option de vente protectrice (Protective Put)'],
  ['portfolio insurance', 'assurance de portefeuille'],
  ['fixed rate', 'taux fixe'],
  ['floating rate', 'taux variable'],
  ['variable rate', 'taux variable'],
  ['spot price', 'prix au comptant (Spot)'],
  ['cash price', 'prix au comptant'],
  ['futures price', 'cours du contrat à terme (Futures)'],
  ['forward price', 'prix à terme (Forward)'],
  ['dividend yield', 'rendement du dividende'],
  ['value of one point', 'valeur d’un point d’indice'],
  ['one point', 'un point d’indice'],
  ['index point', 'point d’indice'],
  ['zero-sum game', 'jeu à somme nulle'],
  ['over-the-counter', 'de gré à gré (OTC)'],
  ['exchange-traded', 'négocié en bourse organisée'],
  ['gives the holder the right, but not the obligation, to', 'confère au détenteur le droit, mais non l’obligation, de'],
  ['gives the buyer the right, but not the obligation, to', 'donne à l’acheteur le droit, et non l’obligation, de'],
  ['right, but not the obligation', 'droit, sans obligation'],
  ['obligates the buyer to', 'oblige l’acheteur à'],
  ['obligates the seller to', 'oblige le vendeur à'],
  ['obligates both parties', 'engage les deux parties'],
  ['eliminates risk of', 'élimine le risque de'],
  ['eliminates the risk of', 'élimine le risque de'],
  ['reduces the risk of', 'réduit le risque de'],
  ['protects against', 'protège contre'],
  ['locks in a price', 'verrouille un prix'],
  ['locks in', 'verrouille'],
  ['stock market', 'marché boursier'],
  ['stock portfolio', 'portefeuille d’actions'],
  ['hedging strategy', 'stratégie de couverture'],
  ['hedgers', 'opérateurs de couverture (Hedgers)'],
  ['hedging', 'couverture (Hedging)'],
  ['speculators', 'spéculateurs'],
  ['speculation', 'spéculation'],
  ['arbitrageurs', 'arbitragistes'],
  ['volatility', 'volatilité'],
  ['leverage', 'effet de levier'],
  ['payoff', 'gain à l’échéance (Payoff)'],
  ['profit', 'profit'],
  ['losses', 'pertes'],
  ['loss', 'perte'],
  ['unlimited loss', 'perte illimitée'],
  ['unlimited profit', 'gain illimité'],
  ['limited to the premium', 'limité à la prime versée'],
  ['premium paid', 'prime payée'],
  ['premium received', 'prime encaissée'],
  ['is equal to', 'est égal à'],
  ['is greater than', 'est supérieur à'],
  ['is less than', 'est inférieur à'],
  ['greater than', 'supérieur à'],
  ['less than', 'inférieur à'],
  ['higher than', 'supérieur à'],
  ['lower than', 'inférieur à'],
  ['increases when', 'augmente lorsque'],
  ['decreases when', 'diminue lorsque'],
  ['increases with', 'augmente avec'],
  ['decreases with', 'diminue avec'],
  ['depends on', 'dépend de'],
  ['results in', 'entraîne'],
  ['leads to', 'conduit à'],
  ['for example', 'par exemple'],
  ['such as', 'tels que'],
  ['on the other hand', 'en revanche'],
  ['in contrast', 'à l’inverse'],
  ['however', 'toutefois'],
  ['therefore', 'par conséquent'],
  ['moreover', 'de plus'],
  ['whereas', 'alors que'],
  ['although', 'bien que'],
  ['because', 'car'],
  ['when', 'lorsque'],
  ['before expiration', 'avant l’échéance'],
  ['at expiration', 'à l’échéance'],
  ['on the expiration date', 'à la date d’échéance'],
  ['value', 'valeur'],
  ['price', 'prix'],
  ['prices', 'prix'],
  ['rate', 'taux'],
  ['rates', 'taux'],
  ['buyer', 'acheteur'],
  ['buyers', 'acheteurs'],
  ['seller', 'vendeur'],
  ['sellers', 'vendeurs'],
  ['holder', 'détenteur'],
  ['writer', 'vendeur (émetteur)'],
  ['contract', 'contrat'],
  ['contracts', 'contrats'],
  ['asset', 'actif'],
  ['assets', 'actifs'],
  ['market', 'marché'],
  ['markets', 'marchés'],
  ['risk', 'risque'],
  ['risks', 'risques'],
  ['return', 'rendement'],
  ['returns', 'rendements'],
  ['portfolio', 'portefeuille'],
  ['investor', 'investisseur'],
  ['investors', 'investisseurs'],
  ['company', 'entreprise'],
  ['firm', 'entreprise'],
  ['bank', 'banque'],
  ['bond', 'obligation'],
  ['bonds', 'obligations'],
  ['stock', 'action'],
  ['stocks', 'actions'],
  ['index', 'indice'],
  ['swap', 'swap'],
  ['swaps', 'swaps'],
  ['margin', 'marge'],
  ['hedge', 'couverture'],
  ['buy', 'acheter'],
  ['sell', 'vendre'],
  ['purchase', 'achat'],
  ['sale', 'vente'],
  ['delivery', 'livraison'],
  ['settlement', 'règlement'],
  ['maturity', 'maturité'],
  ['expiration', 'échéance'],
  ['cash flow', 'flux de trésorerie'],
  ['cash flows', 'flux de trésorerie'],
  ['balance sheet', 'bilan'],
  ['income statement', 'compte de résultat'],
  ['standard deviation', 'écart-type'],
  ['expected return', 'rendement espéré'],
  ['correlation', 'corrélation'],
  ['variance', 'variance'],
  ['equilibrium', 'équilibre'],
  ['inflation', 'inflation'],
  ['currency', 'devise'],
  ['currencies', 'devises'],
  ['exchange rate', 'taux de change'],
  ['borrower', 'emprunteur'],
  ['lender', 'prêteur'],
  ['payments', 'paiements'],
  ['payment', 'paiement'],
  ['payoff at expiration', 'gain à l’échéance'],
  ['profit and loss', 'gains et pertes'],
  ['hedge ratio', 'ratio de couverture'],
  ['call buyer', 'acheteur d’option d’achat (Call)'],
  ['call writer', 'vendeur d’option d’achat (Call)'],
  ['put buyer', 'acheteur d’option de vente (Put)'],
  ['put writer', 'vendeur d’option de vente (Put)'],
  ['stock index', 'indice boursier'],
  ['spot market', 'marché au comptant'],
  ['daily settlement', 'règlement quotidien'],
  ['contract size', 'taille du contrat'],
  ['contract value', 'valeur du contrat'],
  ['breakeven', 'seuil de rentabilité'],
  ['defined as', 'défini comme'],
  ['measured by', 'mesuré par'],
  ['based on', 'fondé sur'],
  ['used to', 'utilisé pour'],
  ['in order to', 'afin de'],
  ['this', 'ce'],
  ['these', 'ces'],
  ['those', 'ces'],
  ['which', 'qui'],
  ['that', 'qui'],
  ['into', 'dans'],
  ['where', 'où'],
  ['while', 'tandis que'],
  ['have', 'ont'],
  ['has', 'a'],
  ['had', 'avait'],
  ['been', 'été'],
  ['both', 'les deux'],
  ['each', 'chaque'],
  ['other', 'autre'],
  ['only', 'uniquement'],
  ['not', 'ne pas'],
  ['also', 'également'],
  ['between', 'entre'],
  ['above', 'au-dessus de'],
  ['below', 'en dessous de'],
  ['with', 'avec'],
  ['without', 'sans'],
  ['using', 'à l’aide de'],
  ['through', 'par'],
  ['between parties', 'entre les parties'],
  ['eliminates', 'élimine'],
  ['reduces', 'réduit'],
  ['increases', 'augmente'],
  ['decreases', 'diminue'],
  ['equals', 'vaut'],
  ['allows', 'permet'],
  ['provides', 'fournit'],
  ['requires', 'exige'],
  ['must', 'doit'],
  ['can', 'peut'],
  ['may', 'peut'],
  ['will', 'va'],
  ['are', 'sont'],
  ['is', 'est'],
  ['the', 'le/la'],
  ['of', 'de'],
  ['and', 'et'],
  ['or', 'ou'],
  ['in', 'dans'],
  ['for', 'pour'],
  ['to', 'à'],
  ['from', 'de'],
  ['by', 'par'],
  ['as', 'comme'],
  ['if', 'si'],
];

const PHRASE_DICT_EN_ZH: Array<[string, string]> = [
  ['risk management with financial derivatives', '金融衍生品风险管理'],
  ['financial derivatives', '金融衍生品'],
  ['stock index futures', '股指期货'],
  ['interest rate swap', '利率互换'],
  ['interest rate swaps', '利率互换'],
  ['currency swap', '货币互换'],
  ['call option', '看涨期权 (Call)'],
  ['put option', '看跌期权 (Put)'],
  ['futures contract', '期货合约'],
  ['forward contract', '远期合约'],
  ['strike price', '行权价 / 执行价格'],
  ['exercise price', '执行价格'],
  ['option premium', '期权费 / 期权权利金'],
  ['breakeven point', '盈亏平衡点'],
  ['in the money', '实值状态'],
  ['at the money', '平值状态'],
  ['out of the money', '虚值状态'],
  ['intrinsic value', '内在价值'],
  ['time value', '时间价值'],
  ['underlying asset', '标的资产'],
  ['notional principal', '名义本金'],
  ['risk-free rate', '无风险利率'],
  ['time to expiration', '距离到期时间'],
  ['marking to market', '逐日盯市结算'],
  ['initial margin', '初始保证金'],
  ['maintenance margin', '维持保证金'],
  ['margin call', '追加保证金通知'],
  ['counterparty risk', '交易对手方风险'],
  ['default risk', '违约风险'],
  ['clearinghouse', '清算所'],
  ['long position', '多头头寸'],
  ['short position', '空头头寸'],
  ['hedging', '套期保值 (对冲)'],
  ['speculation', '投机交易'],
  ['arbitrage', '套利'],
  ['volatility', '波动率'],
  ['fixed rate', '固定利率'],
  ['floating rate', '浮动利率'],
  ['spot price', '现货价格'],
  ['futures price', '期货价格'],
  ['value of one point', '每点指数价值'],
  ['eliminates risk', '消除风险'],
  ['reduces risk', '降低风险'],
  ['buyer', '买方'],
  ['seller', '卖方'],
  ['holder', '持有人'],
  ['profit', '收益'],
  ['loss', '亏损'],
  ['expiration', '到期日'],
  ['maturity', '到期期限'],
  ['portfolio', '投资组合'],
  ['strike', '行权价'],
  ['premium', '期权费'],
  ['hedgers', '套期保值者'],
  ['speculators', '投机者'],
  ['arbitrageurs', '套利者'],
  ['contract size', '合约规模'],
  ['hedge ratio', '对冲比率'],
  ['payoff', '到期收益'],
];

const PHRASE_DICT_FR_EN: Array<[string, string]> = [
  ['gestion des risques par les produits dérivés financiers', 'Risk Management with Financial Derivatives'],
  ['produits dérivés financiers', 'Financial Derivatives'],
  ['contrats à terme sur indices boursiers', 'Stock Index Futures'],
  ['swap de taux d’intérêt', 'Interest Rate Swap'],
  ['swap de devises', 'Currency Swap'],
  ['option d’achat', 'Call Option'],
  ['option de vente', 'Put Option'],
  ['contrat à terme standardisé', 'Futures Contract'],
  ['contrat à terme de gré à gré', 'Forward Contract'],
  ['prix d’exercice', 'Strike Price'],
  ['prime de l’option', 'Option Premium'],
  ['seuil de rentabilité', 'Breakeven Point'],
  ['position acheteuse', 'Long Position'],
  ['position vendeuse', 'Short Position'],
  ['appel de marge', 'Margin Call'],
  ['marge initiale', 'Initial Margin'],
  ['marge de maintien', 'Maintenance Margin'],
  ['chambre de compensation', 'Clearinghouse'],
  ['risque de contrepartie', 'Counterparty Risk'],
  ['actif sous-jacent', 'Underlying Asset'],
  ['capital notionnel', 'Notional Principal'],
  ['taux fixe', 'Fixed Rate'],
  ['taux variable', 'Floating Rate'],
  ['taux sans risque', 'Risk-Free Rate'],
  ['couverture', 'Hedging'],
  ['volatilité', 'Volatility'],
  ['échéance', 'Expiration'],
];

const SORTED_EN_FR = [...PHRASE_DICT_EN_FR].sort((a, b) => b[0].length - a[0].length);
const SORTED_EN_ZH = [...PHRASE_DICT_EN_ZH].sort((a, b) => b[0].length - a[0].length);
const SORTED_FR_EN = [...PHRASE_DICT_FR_EN].sort((a, b) => b[0].length - a[0].length);

function applyPhraseReplacements(
  input: string,
  dict: Array<[string, string]>,
  preserveCase: boolean
): string {
  let out = input;
  for (const [src, dst] of dict) {
    const pattern = new RegExp(`(?<!\\p{L})${escapeRegExp(src)}(?!\\p{L})`, 'giu');
    out = out.replace(pattern, (match) => {
      if (!preserveCase) return dst;
      const startsUpper = /^\p{Lu}/u.test(match);
      return startsUpper ? dst.charAt(0).toUpperCase() + dst.slice(1) : dst;
    });
  }
  return out;
}

export function localizeAcademicText(text: string, targetLang: LangCode): string {
  const clean = repairMojibake(text).replace(/\uFFFD+/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  const srcLang = detectTextLanguage(clean);
  if (srcLang === targetLang) return clean;

  if (targetLang === 'fr' && srcLang === 'en') {
    let translated = applyPhraseReplacements(clean, SORTED_EN_FR, true);
    translated = translated
      .replace(/\bde\s+le\/la\s+/gi, 'du/de la ')
      .replace(/\bà\s+le\/la\s+/gi, 'au/à la ')
      .replace(/\ble\/la\s+(contrats|options|risques|taux|marchés|actifs|prix|acheteurs|vendeurs|pertes|flux|paiements|swaps|actions|obligations|devises|produits|titres|spéculateurs|arbitragistes|opérateurs)\b/gi, 'les $1')
      .replace(/\ble\/la\s+(position|marge|prime|valeur|volatilité|chambre|couverture|spéculation|livraison|maturité|corrélation|variance|banque|entreprise|devise|vente|gestion|taille|date|durée|réévaluation)\b/gi, 'la $1')
      .replace(/\ble\/la\s+(contrat|prix|taux|risque|marché|rendement|portefeuille|bilan|compte|capital|seuil|gain|profit|paiement|sous-jacent|détenteur|vendeur|acheteur|prêteur|emprunteur|swap|cours|jeu|bénéfice)\b/gi, 'le $1')
      .replace(/\ble\/la\s+([aeiouyéèêàîôùûh])/gi, "l'$1")
      .replace(/\ble\/la\s+/gi, 'le ')
      .replace(/\bde\s+les\s+/gi, 'des ')
      .replace(/\bà\s+les\s+/gi, 'aux ')
      .replace(/\bde\s+le\s+/gi, 'du ')
      .replace(/\bà\s+le\s+/gi, 'au ')
      .replace(/\s+/g, ' ')
      .trim();
    return translated;
  }

  if (targetLang === 'zh' && srcLang === 'en') {
    return applyPhraseReplacements(clean, SORTED_EN_ZH, false)
      .replace(/\s+/g, ' ')
      .trim();
  }

  if (targetLang === 'en' && srcLang === 'fr') {
    return applyPhraseReplacements(clean, SORTED_FR_EN, true)
      .replace(/\s+/g, ' ')
      .trim();
  }

  if (targetLang === 'zh' && srcLang === 'fr') {
    const enBridge = applyPhraseReplacements(clean, SORTED_FR_EN, false);
    return applyPhraseReplacements(enBridge, SORTED_EN_ZH, false)
      .replace(/\s+/g, ' ')
      .trim();
  }

  return clean;
}

function hasResidualForeignLeak(text: string, targetLang: LangCode): boolean {
  if (targetLang === 'en') return false;
  const clean = text.trim();
  if (!clean) return false;
  const words = clean.split(/\s+/);
  if (words.length < 4) return false;
  const foreignEnStop = (
    clean.match(
      /\b(?:the|which|that|this|these|those|with|from|into|when|where|while|whereas|although|because|obligates|provides|allows|eliminates|reduces|requires|between|whether|unless|would|could|should|their|they|have|has|had|been|being|both|each|other|such|than|only|not)\b/gi
    ) || []
  ).length;
  if (targetLang === 'fr' && foreignEnStop >= 2 && foreignEnStop / words.length >= 0.18) {
    return true;
  }
  if (targetLang === 'zh' && foreignEnStop >= 2) {
    return true;
  }
  return false;
}

function tidyCompletePhrase(text: string, maxLen = 190): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) {
    return clean;
  }
  // Prefer cutting at a complete sentence boundary before maxLen
  const candidate = clean.slice(0, maxLen);
  const lastSentenceEnd = Math.max(
    candidate.lastIndexOf('. '),
    candidate.lastIndexOf('! '),
    candidate.lastIndexOf('? '),
    candidate.lastIndexOf('。')
  );
  if (lastSentenceEnd >= 45) {
    return candidate.slice(0, lastSentenceEnd + 1).trim();
  }
  // Otherwise cut cleanly at a clause/word boundary (never inside a word)
  const lastSemi = Math.max(candidate.lastIndexOf(' ; '), candidate.lastIndexOf('; '), candidate.lastIndexOf(', '));
  if (lastSemi >= Math.floor(maxLen * 0.55)) {
    return candidate.slice(0, lastSemi).trim();
  }
  const lastSpace = candidate.lastIndexOf(' ');
  const trimmed = lastSpace >= 35 ? candidate.slice(0, lastSpace).trim() : candidate.trim();
  return trimmed.replace(/[,;:\-–—]+$/, '').trim();
}

function isIncompleteFragment(s: string): boolean {
  const t = s.trim();
  if (!t) return true;
  if (t.includes('|')) return true;
  if (/^[-=*_#>{]/.test(t)) return true;
  if (/\b(?:de|du|des|à|au|aux|et|ou|en|par|pour|avec|sans|of|the|and|or|to|with|for|by|in|on|at)$/i.test(t)) {
    return true;
  }
  const hasMathOrQuant = /[=+\-×*/%$€£¥]|\d/.test(t);
  const letters = (t.match(/\p{L}/gu) || []).length;
  if (hasMathOrQuant) {
    return t.length < 10 || letters < 4;
  }
  if (t.length < 24) return true;
  if (letters < 14 || letters / t.length < 0.42) return true;
  return false;
}

function deduceTitleFromExcerpt(
  excerpt: string,
  fallback: string,
  lang: LangCode
): string {
  const lines = excerpt
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => !isNoiseOrTableLine(l));

  for (const line of lines) {
    if (line.length > 92) continue;
    const cleaned = cleanThemeHeading(line);
    if (isConceptualTitle(cleaned) && cleaned.length <= 84) {
      return localizeAcademicText(cleaned, lang);
    }
  }

  const terms = extractKeyTerms(excerpt, 3).map((t) => localizeAcademicText(t, lang));
  if (terms.length > 0) {
    return terms.slice(0, 2).join(' · ').slice(0, 84);
  }
  return localizeAcademicText(cleanThemeHeading(fallback) || fallback, lang);
}

export function classifyStudyDocument(
  rawSourceText: string,
  subject: string
): { docType: StudyDocType; detectedThemes: string[] } {
  const trimmed = rawSourceText.trim();
  const subjectThemes = subject
    .split(/[,;|/\n]+/)
    .map((s) => cleanThemeHeading(s))
    .filter((s) => isConceptualTitle(s));

  if (!trimmed) {
    return {
      docType: 'SYLLABUS_OR_SLIDES',
      detectedThemes: subjectThemes.slice(0, 14),
    };
  }

  const hasSlideMarkers = /^---\s*DIAPOSITIVE\s+\d+\s*---$/im.test(trimmed);
  const hasSheetMarkers = /^---\s*FEUILLE\s*:/im.test(trimmed);

  const slideTitles: string[] = [];
  if (hasSlideMarkers) {
    const slideBlocks = trimmed.split(/^---\s*DIAPOSITIVE\s+\d+\s*---$/im).slice(1);
    for (const block of slideBlocks) {
      const candidateLine = block
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => !isNoiseOrTableLine(l) && isConceptualTitle(l) && cleanThemeHeading(l).length <= 95);
      if (candidateLine) {
        slideTitles.push(cleanThemeHeading(candidateLine));
      }
    }
  }

  const rawLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => !isNoiseOrTableLine(l) && l.length >= 3);

  const proseWithoutMarkers = trimmed
    .replace(/^---\s.+\s---$/gm, '')
    .replace(/^===\s.+\s===$/gm, '')
    .replace(/\[(?:Notes du présentateur|Tableau|SmartArt|Graphique)\]\s*/gi, '');

  const longProseParagraphs = proseWithoutMarkers
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(
      (p) =>
        p.length > 220 &&
        /[.!?。]/.test(p) &&
        (p.match(/^[•\-*]/gm)?.length ?? 0) <= 1
    );

  const bulletOrHeadingLines = rawLines.filter(
    (l) =>
      /^(?:[-*•▪◦]|#{1,4}\s|(?:[IVXLC]+|\d+(?:\.\d+)*)[.)\]:]|chapitre|chapter|partie|section|module|th[èe]me|unit[ée]?|第[一二三四五六七八九十0-9]+[章节讲])/i.test(
        l
      ) ||
      (l.length <= 82 && !/[.!?。]$/.test(l))
  );

  const avgLineLen =
    rawLines.length > 0
      ? rawLines.reduce((acc, l) => acc + l.length, 0) / rawLines.length
      : trimmed.length;
  const headingRatio =
    rawLines.length > 0 ? bulletOrHeadingLines.length / rawLines.length : 1;

  const hasExplicitSyllabusCue =
    /\b(sommaire|table des mati[èe]res|programme|syllabus|plan du cours|table of contents|course outline)\b|目录|教学大纲/i.test(
      trimmed.slice(0, 1200)
    );

  const isSyllabusOrSlides =
    (hasSlideMarkers && longProseParagraphs.length < 4) ||
    (hasSheetMarkers && longProseParagraphs.length < 2) ||
    (trimmed.length < 1500 && longProseParagraphs.length === 0) ||
    (longProseParagraphs.length <= 1 && (headingRatio >= 0.48 || avgLineLen < 80)) ||
    (hasExplicitSyllabusCue && longProseParagraphs.length < 2);

  const candidatePool = [
    ...slideTitles,
    ...(isSyllabusOrSlides ? rawLines : bulletOrHeadingLines),
  ];

  const seen = new Set<string>();
  const detectedThemes: string[] = [];

  for (const line of candidatePool) {
    if (/^[A-Za-zÀ-ÿ0-9_\s]+>\s*Ligne\s+\d+\s*:/i.test(line)) continue;
    const cleaned = cleanThemeHeading(line);
    if (
      !isConceptualTitle(cleaned) ||
      cleaned.length > 95 ||
      /^(sommaire|table des mati[èe]res|syllabus|programme|table of contents|outline|plan du cours|introduction|conclusion|merci|questions|目录)$/i.test(
        cleaned
      )
    ) {
      continue;
    }
    const key = normalizeToken(cleaned);
    if (!seen.has(key)) {
      seen.add(key);
      detectedThemes.push(cleaned);
    }
    if (detectedThemes.length >= 14) break;
  }

  if (detectedThemes.length === 0 && subjectThemes.length > 0) {
    detectedThemes.push(...subjectThemes);
  }

  return {
    docType: isSyllabusOrSlides ? 'SYLLABUS_OR_SLIDES' : 'FULL_COURSE',
    detectedThemes: detectedThemes.slice(0, 14),
  };
}

function reconstructWrappedLines(rawText: string): string[] {
  const rawLines = rawText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => !isNoiseOrTableLine(l));

  const merged: string[] = [];
  for (const rawLine of rawLines) {
    const line = rawLine
      .replace(/\*\*/g, '')
      .replace(/^[-*•▪◦‣]\s*/, '')
      .replace(/^\[(?:Notes du présentateur|Tableau|SmartArt|Graphique)\]\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!line || line.length < 4) continue;
    const prev = merged[merged.length - 1];
    const isBulletStart = /^[-*•▪◦‣]/.test(rawLine);
    const prevEnded = prev ? /[.!?。:]$/.test(prev) : true;
    const startsContinuation = /^[a-zà-ÿ(,;]/.test(line);
    if (prev && !isBulletStart && (!prevEnded || startsContinuation) && prev.length + line.length < 460) {
      merged[merged.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ').trim();
    } else {
      merged.push(line);
    }
  }
  return merged;
}

function splitSentences(text: string): string[] {
  const lines = reconstructWrappedLines(text);
  const out: string[] = [];
  for (const block of lines) {
    const parts = block.split(/(?<=[.!?。])\s+/);
    for (const part of parts) {
      const s = part.trim();
      if (!isIncompleteFragment(s) && s.length <= 520) {
        out.push(s);
      }
    }
  }
  return out;
}

function extractKeyTerms(text: string, limit = 24): string[] {
  const stop = new Set([
    'dans', 'avec', 'pour', 'sans', 'sous', 'entre', 'cette', 'sont', 'être',
    'avoir', 'faire', 'comme', 'plus', 'moins', 'aussi', 'alors', 'donc', 'mais',
    'elle', 'nous', 'vous', 'leur', 'leurs', 'tout', 'tous', 'toute', 'selon',
    'chapitre', 'chapter', 'module', 'section', 'partie', 'cours', 'diapositive',
    'slide', 'edition', 'feuille', 'ligne', 'tableau', 'smartart', 'graphique',
    'document', 'notes', 'that', 'this', 'with', 'from', 'have', 'will', 'they',
    'their', 'about', 'which', 'when', 'where', 'there', 'these', 'those', 'into',
    'than', 'what', 'were', 'been', 'being', 'does', 'other', 'such', 'only',
    'copyright', 'reserved', 'rights', 'mcgraw', 'hill', 'pearson',
  ]);
  const counts = new Map<string, number>();

  // Prioritize bolded Markdown terms first (excluding table headers)
  const noTableText = text
    .split(/\r?\n/)
    .filter((l) => !l.includes('|'))
    .join('\n');

  const boldMatches = noTableText.match(/\*\*([^*]{3,48})\*\*/g) || [];
  for (const bm of boldMatches) {
    const clean = sanitizeMemoryConcept(bm.slice(2, -2));
    if (clean && !stop.has(clean.toLowerCase()) && isConceptualTitle(clean)) {
      counts.set(clean, (counts.get(clean) ?? 0) + 5);
    }
  }

  // Prioritize multi-word capitalized conceptual phrases (e.g. "Stock Index Futures", "Call Option")
  const phraseMatches =
    noTableText.match(/\b[A-ZÀ-ÿ][a-zà-ÿ]{2,}(?:\s+(?:of|and|de|d'|sur|à|the)?\s*[A-ZÀ-ÿ][a-zà-ÿ]{2,}){1,3}\b/g) || [];
  for (const pm of phraseMatches) {
    const clean = sanitizeMemoryConcept(pm);
    if (clean && !stop.has(clean.toLowerCase()) && isConceptualTitle(clean)) {
      counts.set(clean, (counts.get(clean) ?? 0) + 3);
    }
  }

  const words = repairMojibake(noTableText)
    .replace(/\uFFFD+/g, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w));

  for (const w of words) {
    const low = w.toLowerCase();
    if (stop.has(low)) continue;
    const clean = sanitizeMemoryConcept(w);
    if (!clean) continue;
    counts.set(clean, (counts.get(clean) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word)
    .slice(0, limit);
}

/**
 * Découpe intelligemment un corpus multi-documents normalisé (PPTX, XLSX, PDF, DOCX, PAGES)
 * en chapitres structurés StudyChapter[], en conservant 100% des extraits sources sans troncature.
 */
export function segmentNormalizedCorpusIntoChapters(
  rawCorpusText: string,
  subject: string,
  detectedThemes: string[] = [],
  sourceFiles: string[] = [],
  lang: LangCode = 'fr'
): StudyChapter[] {
  const trimmed = rawCorpusText.trim();
  const defaultSubjectLabel =
    lang === 'en' ? 'Course' : lang === 'zh' ? '课程' : 'Cours';
  const effectiveSubject = subject.trim() || sourceFiles[0] || defaultSubjectLabel;

  if (!trimmed) {
    const seedTitles =
      detectedThemes.length > 0 ? detectedThemes : [effectiveSubject];
    return seedTitles.slice(0, 12).map((title, idx) => ({
      id: `ch_${idx + 1}`,
      title,
      sourceDoc: sourceFiles[0] || effectiveSubject,
      sourceExcerpt: title,
      fullLesson: '',
      questionHistory: [],
      concepts: [title],
    }));
  }

  // Split first by document markers `=== DOCUMENT : name (FMT) ===`
  const docBlocks: Array<{ docName: string; body: string }> = [];
  const docSplitRegex = /^===\s*DOCUMENT\s*:\s*([^\n]+?)\s*===$/gim;
  const docMatches = Array.from(trimmed.matchAll(docSplitRegex));

  if (docMatches.length > 0) {
    for (let i = 0; i < docMatches.length; i++) {
      const m = docMatches[i];
      const headerLabel = (m[1] || sourceFiles[i] || `Document ${i + 1}`).trim();
      const docName = headerLabel.replace(/\s*\([^)]+\)\s*$/, '').trim();
      const start = (m.index ?? 0) + m[0].length;
      const end =
        i + 1 < docMatches.length ? (docMatches[i + 1].index ?? trimmed.length) : trimmed.length;
      const body = trimmed.slice(start, end).trim();
      if (body) docBlocks.push({ docName, body });
    }
  } else {
    docBlocks.push({
      docName: sourceFiles[0] || effectiveSubject,
      body: trimmed,
    });
  }

  const chapters: StudyChapter[] = [];
  const seenTitles = new Set<string>();

  const pushChapter = (rawTitle: string, sourceDoc: string, excerpt: string) => {
    const cleanedExcerpt = excerpt.trim();
    if (!cleanedExcerpt) return;
    let title = cleanThemeHeading(rawTitle).slice(0, 88);
    if (!isConceptualTitle(title)) {
      title = deduceTitleFromExcerpt(cleanedExcerpt, `${sourceDoc} (${chapters.length + 1})`, lang);
    } else {
      title = localizeAcademicText(title, lang).slice(0, 88);
    }
    const norm = normalizeToken(title);
    if (seenTitles.has(norm)) {
      title = `${title} · ${chapters.length + 1}`;
    }
    seenTitles.add(normalizeToken(title));

    chapters.push({
      id: `ch_${chapters.length + 1}`,
      title,
      sourceDoc,
      sourceExcerpt: cleanedExcerpt,
      fullLesson: '',
      questionHistory: [],
      concepts: extractKeyTerms(`${title}\n${cleanedExcerpt}`, 8).map((c) =>
        localizeAcademicText(c, lang)
      ),
    });
  };

  for (const doc of docBlocks) {
    const lines = doc.body.split(/\r?\n/);

    // 1. Check for Excel Sheets (`--- FEUILLE : ... ---`)
    const sheetMarkerIndices = lines
      .map((l, idx) => ({ l: l.trim(), idx }))
      .filter((x) => /^---\s*FEUILLE\s*:\s*.+---$/i.test(x.l));

    if (sheetMarkerIndices.length > 0) {
      for (let i = 0; i < sheetMarkerIndices.length; i++) {
        const cur = sheetMarkerIndices[i];
        const nextIdx =
          i + 1 < sheetMarkerIndices.length ? sheetMarkerIndices[i + 1].idx : lines.length;
        const sheetTitle = cur.l
          .replace(/^---\s*FEUILLE\s*:\s*/i, '')
          .replace(/\s*---$/, '')
          .trim();
        const slice = lines.slice(cur.idx + 1, nextIdx).join('\n').trim();
        if (slice) {
          pushChapter(sheetTitle || `${doc.docName} · ${i + 1}`, doc.docName, slice);
        }
      }
      continue;
    }

    // 2. Check for PowerPoint Slides (`--- DIAPOSITIVE N ---`)
    const slideMarkerIndices = lines
      .map((l, idx) => ({ l: l.trim(), idx }))
      .filter((x) => /^---\s*DIAPOSITIVE\s+\d+\s*---$/i.test(x.l));

    if (slideMarkerIndices.length > 0) {
      const slideUnits: Array<{ title: string; content: string }> = [];
      for (let i = 0; i < slideMarkerIndices.length; i++) {
        const cur = slideMarkerIndices[i];
        const nextIdx =
          i + 1 < slideMarkerIndices.length ? slideMarkerIndices[i + 1].idx : lines.length;
        const slideLines = lines.slice(cur.idx + 1, nextIdx);
        const rawBody = slideLines.join('\n').trim();
        const firstConceptual = slideLines
          .map((l) => l.trim())
          .find((l) => !isNoiseOrTableLine(l) && isConceptualTitle(l));
        const slideLabel = lang === 'en' ? 'Slide' : lang === 'zh' ? '幻灯片' : 'Diapositive';
        const title = firstConceptual
          ? localizeAcademicText(cleanThemeHeading(firstConceptual), lang)
          : deduceTitleFromExcerpt(rawBody, `${slideLabel} ${i + 1}`, lang);
        slideUnits.push({
          title,
          content: rawBody,
        });
      }

      const groupSize = slideUnits.length <= 6 ? 1 : slideUnits.length <= 16 ? 2 : 3;
      for (let i = 0; i < slideUnits.length; i += groupSize) {
        const group = slideUnits.slice(i, i + groupSize);
        const bestGroupTitle =
          group.find((g) => isConceptualTitle(g.title))?.title ||
          deduceTitleFromExcerpt(
            group.map((g) => g.content).join('\n'),
            `Section ${Math.floor(i / groupSize) + 1}`,
            lang
          );
        const combined = group
          .map((g) => g.content)
          .filter(Boolean)
          .join('\n\n');
        pushChapter(bestGroupTitle, doc.docName, combined);
      }
      continue;
    }

    // 3. Check for explicit headings / chapters / pages in PDF, DOCX, PAGES, TXT
    const headingRegex =
      /^(?:#{1,3}\s+.+|(?:chapitre|chapter|module|section|partie|part|th[èe]me|unit[ée]?|le[cç]on)\s*[0-9IVXLC]+(?:\.[0-9]+)*\s*[:.\-–—]?.*|(?:[IVXLC]+|\d+(?:\.\d+)?)[.)]\s+[A-ZÀ-ÿ\u4e00-\u9fff].{2,80}|第[一二三四五六七八九十百0-9]+[章节讲课节].*)$/i;

    const headingPositions: Array<{ title: string; idx: number }> = [];
    for (let i = 0; i < lines.length; i++) {
      const tLine = lines[i].trim();
      if (tLine.length >= 4 && tLine.length <= 110 && headingRegex.test(tLine) && !/[.!?。]$/.test(tLine)) {
        headingPositions.push({ title: tLine, idx: i });
      }
    }

    if (headingPositions.length >= 2) {
      // Include preamble before first heading if substantial
      if (headingPositions[0].idx > 2) {
        const preamble = lines.slice(0, headingPositions[0].idx).join('\n').trim();
        if (preamble.length > 180) {
          const introLabel = lang === 'zh' ? '引言' : 'Introduction';
          pushChapter(`${doc.docName} — ${introLabel}`, doc.docName, preamble);
        }
      }
      for (let i = 0; i < headingPositions.length; i++) {
        const start = headingPositions[i].idx + 1;
        const end =
          i + 1 < headingPositions.length ? headingPositions[i + 1].idx : lines.length;
        const body = lines.slice(start, end).join('\n').trim();
        if (body.length > 20) {
          pushChapter(headingPositions[i].title, doc.docName, body);
        }
      }
      continue;
    }

    // 4. Fallback: Split by PDF page markers (`--- PAGE N ---`) or character windows (~4000 chars) on paragraphs
    const pageChunks = doc.body.split(/^---\s*PAGE\s+\d+\s*---$/im).map((p) => p.trim()).filter(Boolean);
    const partLabel = lang === 'en' ? 'Part' : lang === 'zh' ? '第' : 'Partie';
    if (pageChunks.length >= 2) {
      const pagesPerChapter = pageChunks.length <= 5 ? 1 : Math.ceil(pageChunks.length / 5);
      for (let i = 0; i < pageChunks.length; i += pagesPerChapter) {
        const slice = pageChunks.slice(i, i + pagesPerChapter).join('\n\n');
        const firstLine = slice
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.length >= 4 && l.length <= 90);
        const title =
          detectedThemes[chapters.length] ||
          (firstLine ? cleanThemeHeading(firstLine) : `${doc.docName} · p.${i + 1}`);
        pushChapter(title, doc.docName, slice);
      }
    } else if (doc.body.length > 4800) {
      const paragraphs = doc.body.split(/\n{2,}/);
      let acc = '';
      let chunkIdx = 1;
      for (const p of paragraphs) {
        if (acc.length + p.length > 4200 && acc.length > 600) {
          const chunkTitle =
            lang === 'zh'
              ? `${doc.docName} · 第 ${chunkIdx} 部分`
              : `${doc.docName} · ${partLabel} ${chunkIdx}`;
          const title = detectedThemes[chapters.length] || chunkTitle;
          pushChapter(title, doc.docName, acc);
          acc = p;
          chunkIdx++;
        } else {
          acc = acc ? `${acc}\n\n${p}` : p;
        }
      }
      if (acc.trim()) {
        const chunkTitle =
          lang === 'zh'
            ? `${doc.docName} · 第 ${chunkIdx} 部分`
            : `${doc.docName} · ${partLabel} ${chunkIdx}`;
        const title = detectedThemes[chapters.length] || chunkTitle;
        pushChapter(title, doc.docName, acc);
      }
    } else {
      const title =
        docBlocks.length > 1
          ? doc.docName.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ')
          : detectedThemes[0] || effectiveSubject;
      pushChapter(title, doc.docName, doc.body);
    }
  }

  // If syllabus lines produced themes without large excerpts, promote themes into chapters
  if (chapters.length === 1 && detectedThemes.length >= 3 && chapters[0].sourceExcerpt.length < 2400) {
    const sharedExcerpt = chapters[0].sourceExcerpt;
    const docName = chapters[0].sourceDoc;
    return detectedThemes.slice(0, 12).map((theme, idx) => ({
      id: `ch_${idx + 1}`,
      title: theme,
      sourceDoc: docName,
      sourceExcerpt: sharedExcerpt,
      fullLesson: '',
      questionHistory: [],
      concepts: [theme, ...extractKeyTerms(sharedExcerpt, 4)],
    }));
  }

  return chapters.slice(0, 16);
}

function isWikiSummaryDomainRelevant(
  summary: string,
  wikiTitle: string,
  sanitizedQuery: string,
  domainKeywordSet: Set<string>
): boolean {
  const combinedNorm = normalizeToken(`${wikiTitle} ${summary}`);

  // Hard block absurd off-domain false positives (movies, 9/11 attacks, chemical elements/isotopes, bands, etc.)
  // unless the document itself actually discusses them
  const offDomainSignals: Array<[RegExp, RegExp]> = [
    [
      /\b(?:film|movie|slasher|horror|friday the 13th|sequel|directed by|screenplay|box office|album|band|single|television|sitcom|téléfilm|film d'horreur|恐怖片|电影)\b/i,
      /\b(?:cinema|film|movie|horreur|band|album)\b/i,
    ],
    [
      /\b(?:september 11|9\/11|al-qaeda|terrorist|hijacked|world trade center|attentats|terrorisme|恐怖袭击)\b/i,
      /\b(?:terrorism|terrorist|al-qaeda|9\/11)\b/i,
    ],
    [
      /\b(?:chemical element|atomic number|isotope|periodic table|noble gas|alkali|élément chimique|numéro atomique|化学元素|同位素)\b/i,
      /\b(?:chemistry|chimie|isotope|atom|periodic|élément|element)\b/i,
    ],
    [
      /\b(?:video game|playstation|nintendo|xbox|jeu vidéo|电子游戏)\b/i,
      /\b(?:video game|gaming|jeu vidéo)\b/i,
    ],
  ];

  const domainText = Array.from(domainKeywordSet).join(' ');
  for (const [wikiTrapRx, allowedInCorpusRx] of offDomainSignals) {
    if (wikiTrapRx.test(combinedNorm) && !allowedInCorpusRx.test(domainText)) {
      return false;
    }
  }

  // Verify real semantic overlap with either the domain corpus or conceptual tokens of the query
  const summaryWords = combinedNorm
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const summarySet = new Set(summaryWords);

  let domainOverlap = 0;
  for (const dk of domainKeywordSet) {
    if (dk.length >= 4 && summarySet.has(dk)) {
      domainOverlap++;
      if (domainOverlap >= 2) break;
    }
  }
  if (domainOverlap >= 2) return true;

  const queryConceptWords = normalizeToken(sanitizedQuery)
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const queryMatches = queryConceptWords.filter((qw) => summarySet.has(qw)).length;

  return domainOverlap >= 1 && queryMatches >= 1;
}

async function fetchSingleWikipediaSummary(
  query: string,
  lang: LangCode,
  domainKeywordSet: Set<string>
): Promise<StudyWikiKnowledgeItem | null> {
  const wikiLang = lang === 'zh' ? 'zh' : lang === 'en' ? 'en' : 'fr';
  const cleanQuery = cleanThemeHeading(query).slice(0, 90);
  if (!isConceptualTitle(cleanQuery)) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);

  try {
    const searchUrl = `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      cleanQuery
    )}&srlimit=2&utf8=&format=json&origin=*`;
    const searchResp = await fetch(searchUrl, { signal: ctrl.signal });
    if (!searchResp.ok) return null;
    const searchJson = (await searchResp.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const candidates = (searchJson.query?.search || [])
      .map((s) => s.title)
      .filter((t): t is string => Boolean(t));

    for (const pageTitle of candidates) {
      const summaryUrl = `https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        pageTitle.replace(/ /g, '_')
      )}`;
      const sumResp = await fetch(summaryUrl, { signal: ctrl.signal });
      if (!sumResp.ok) continue;
      const sumJson = (await sumResp.json()) as {
        type?: string;
        title?: string;
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      if (sumJson.type === 'disambiguation') continue;
      const extract = (sumJson.extract || '').trim();
      if (extract.length < 40) continue;

      if (
        !isWikiSummaryDomainRelevant(
          extract,
          sumJson.title || pageTitle,
          cleanQuery,
          domainKeywordSet
        )
      ) {
        continue;
      }

      return {
        topic: cleanQuery,
        title: sumJson.title || pageTitle,
        summary: extract,
        url: sumJson.content_urls?.desktop?.page,
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWikipediaKnowledge(
  themes: string[],
  subject: string,
  lang: LangCode,
  chaptersContext: StudyChapter[] = []
): Promise<StudyWikiKnowledgeItem[]> {
  // Build global semantic signature of the document to filter off-domain hits
  const domainCorpus = [
    subject,
    ...themes,
    ...chaptersContext.map((c) => `${c.title}\n${c.sourceExcerpt.slice(0, 1200)}`),
  ].join('\n');
  const domainKeywords = extractKeyTerms(domainCorpus, 45).flatMap((k) => [
    normalizeToken(k),
    normalizeToken(localizeAcademicText(k, lang)),
  ]);
  const domainKeywordSet = new Set(
    domainKeywords
      .flatMap((k) => k.split(/\s+/))
      .filter((w) => w.length >= 4)
  );

  const cleanSubject = isConceptualTitle(subject)
    ? localizeAcademicText(cleanThemeHeading(subject), lang)
    : '';

  const queries: string[] = [];
  const seen = new Set<string>();
  const addQuery = (raw: string, fallbackExcerpt = '') => {
    let cleaned = cleanThemeHeading(raw);
    if (!isConceptualTitle(cleaned) && fallbackExcerpt) {
      cleaned = deduceTitleFromExcerpt(fallbackExcerpt, '', lang);
    }
    if (!isConceptualTitle(cleaned)) return;
    const localized = localizeAcademicText(cleaned, lang);
    if (!isConceptualTitle(localized)) return;
    const k = normalizeToken(localized);
    if (!seen.has(k)) {
      seen.add(k);
      queries.push(localized);
    }
  };

  for (let i = 0; i < themes.length; i++) {
    addQuery(themes[i], chaptersContext[i]?.sourceExcerpt || '');
    if (queries.length >= 10) break;
  }
  if (cleanSubject) {
    addQuery(cleanSubject);
  }

  const results = await Promise.all(
    queries.slice(0, 10).map(async (q) => {
      const direct = await fetchSingleWikipediaSummary(q, lang, domainKeywordSet);
      if (direct) return direct;
      if (cleanSubject && normalizeToken(q) !== normalizeToken(cleanSubject)) {
        return fetchSingleWikipediaSummary(`${cleanSubject} ${q}`, lang, domainKeywordSet);
      }
      return null;
    })
  );

  const deduped: StudyWikiKnowledgeItem[] = [];
  const seenTitles = new Set<string>();
  for (const item of results) {
    if (!item) continue;
    const tk = normalizeToken(item.title);
    if (seenTitles.has(tk)) continue;
    seenTitles.add(tk);
    deduped.push(item);
  }
  return deduped;
}

interface CleanChapterStatements {
  definitions: string[];
  mechanisms: string[];
  formulas: string[];
  examples: string[];
  traps: string[];
  dataRows: string[];
  allClean: string[];
}

function extractCleanChapterStatements(
  excerpt: string,
  chapterTitle: string,
  lang: LangCode
): CleanChapterStatements {
  const rawLines = excerpt
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4 && !/^---/.test(l) && !/^===/.test(l));

  const dataRows = rawLines
    .filter(
      (l) =>
        />\s*Ligne\s+\d+\s*:/i.test(l) ||
        /^\[(?:Tableau|SmartArt|Graphique)\]/i.test(l)
    )
    .map((l) => localizeAcademicText(l.replace(/^\[(?:Tableau|SmartArt|Graphique)\]\s*/i, ''), lang))
    .filter((l) => l.length >= 12 && !l.includes('|'));

  const mergedLines = reconstructWrappedLines(excerpt);
  const definitions: string[] = [];
  const mechanisms: string[] = [];
  const formulas: string[] = [];
  const examples: string[] = [];
  const traps: string[] = [];
  const allClean: string[] = [];
  const seen = new Set<string>();

  for (const raw of mergedLines) {
    if (/>\s*Ligne\s+\d+\s*:/i.test(raw)) continue;
    const cleanedRaw = cleanThemeHeading(raw);
    if (normalizeToken(cleanedRaw) === normalizeToken(chapterTitle)) continue;
    if (isIncompleteFragment(raw)) continue;

    let localized = localizeAcademicText(raw, lang);
    if (!localized || isIncompleteFragment(localized)) continue;

    if (hasResidualForeignLeak(localized, lang)) {
      const hasMathOrQuant = /[=+\-×*/%$€£¥]|\d/.test(localized);
      if (!hasMathOrQuant) continue;
      // Salvage quantitative formulas/figures cleanly in targetLang without leaking raw foreign syntax
      const mathSegments = localized.match(/[A-Za-z0-9À-ÿαβ$€£¥().\s]*[=+\-×*/%$€£¥][A-Za-z0-9À-ÿαβ$€£¥().\s]*/g) || [];
      const quantNote = mathSegments.map((m) => m.trim()).filter(Boolean).slice(0, 2).join(' ; ');
      if (!quantNote || hasResidualForeignLeak(quantNote, lang)) continue;
      localized =
        lang === 'zh'
          ? `${chapterTitle} — 关键数量关系：${quantNote}`
          : `${chapterTitle} — Relation quantitative : ${quantNote}`;
    }

    const key = normalizeToken(localized);
    if (seen.has(key)) continue;
    seen.add(key);

    const complete = tidyCompletePhrase(localized, 320);
    const hasQuant = /[=+\-×*/%$€£¥]|\d/.test(complete);
    if (complete.length < (hasQuant ? 12 : 22)) continue;
    allClean.push(complete);

    if (
      /[=+\-×*/%]|\$\s*\d|\d\s*\$|\b(?:point|multiplier|multiplicateur|seuil|breakeven|formule|formula|x\s*[+-]\s*[αβ]|index\s*\*)\b/i.test(
        complete
      )
    ) {
      formulas.push(complete);
    } else if (
      /\b(?:exemple|example|cas|suppose|supposons|par exemple|for example|illustration|notamment|s&p\s*500)\b|\d+\s*(?:\$|€|%|points?)/i.test(
        complete
      )
    ) {
      examples.push(complete);
    } else if (
      /\b(?:risque|risk|piège|trap|attention|exception|cependant|toutefois|contrairement|unlike|whereas|however|appel de marge|margin call|contrepartie|counterparty|défaut|default|illimitée|unlimited|expire worthless)\b|风险|陷阱|例外/i.test(
        complete
      )
    ) {
      traps.push(complete);
    } else if (
      /\b(?:est un|est une|désigne|correspond à|confère|oblige|engage|is a|is an|gives the|obligates|refers to|means)\b|是指|定义为/i.test(
        complete
      )
    ) {
      definitions.push(complete);
    } else {
      mechanisms.push(complete);
    }
  }

  return {
    definitions,
    mechanisms,
    formulas,
    examples,
    traps,
    dataRows,
    allClean,
  };
}

function buildDenseChapterLessonMarkdown(
  chapter: StudyChapter,
  topic: string,
  wiki: StudyWikiKnowledgeItem | undefined,
  lang: LangCode
): string {
  const st = extractCleanChapterStatements(chapter.sourceExcerpt, chapter.title, lang);
  const cleanConcepts = chapter.concepts
    .map((c) => localizeAcademicText(c, lang))
    .filter((c) => isConceptualTitle(c))
    .slice(0, 6);

  const L = {
    fr: {
      defTitle: 'Définitions & Fondements conceptuels',
      mechTitle: 'Mécanismes, Règles & Formules clés',
      dataTitle: 'Exemples chiffrés, Données & Cas pratiques',
      tableTitle: 'Tableau de synthèse analytique',
      tableHeader: '| Notion / Instrument | Mécanisme ou Formule | Illustration / Donnée | Point de vigilance |',
      trapTitle: 'Risques, Limites & Points de vigilance',
      conceptFocus: (c: string) =>
        `**${c}** désigne l’un des mécanismes structurants de **${chapter.title}** dans le cadre de **${topic}**.`,
      verifyDomainCondition: (c: string) =>
        `Contrôler le sens de la position (acheteur vs vendeur), les unités de cotation et l’échéance applicables à ${c}.`,
      defaultDataCase: (c: string) =>
        `Application directe sur ${c} à partir des paramètres contractuels du chapitre.`,
    },
    en: {
      defTitle: 'Core Definitions & Conceptual Foundations',
      mechTitle: 'Key Mechanisms, Rules & Formulas',
      dataTitle: 'Quantitative Examples, Data & Practical Cases',
      tableTitle: 'Analytical Synthesis Table',
      tableHeader: '| Concept / Instrument | Mechanism or Formula | Example / Quantitative Note | Risk / Caveat |',
      trapTitle: 'Risks, Limitations & Critical Checks',
      conceptFocus: (c: string) =>
        `**${c}** is a core analytical element of **${chapter.title}** within **${topic}**.`,
      verifyDomainCondition: (c: string) =>
        `Check position direction (long vs short), contract multiplier/units, and maturity conditions for ${c}.`,
      defaultDataCase: (c: string) =>
        `Direct application of ${c} using the chapter's contract specifications.`,
    },
    zh: {
      defTitle: '核心定义与理论基础',
      mechTitle: '核心机制、规则与关键公式',
      dataTitle: '量化示例、数据与实战应用',
      tableTitle: '核心知识对比与综合表',
      tableHeader: '| 核心概念 / 工具 | 机制或公式 | 量化示例 / 说明 | 风险与注意事项 |',
      trapTitle: '风险控制、边界条件与注意事项',
      conceptFocus: (c: string) =>
        `“**${c}**”是《**${topic}**》中“**${chapter.title}**”专题的核心知识点。`,
      verifyDomainCondition: (c: string) =>
        `应用“${c}”时需重点核对头寸方向（多头与空头）、合约乘数及到期交割条件。`,
      defaultDataCase: (c: string) =>
        `结合本专题合约参数对“${c}”进行的定量计算与场景应用。`,
    },
  }[lang];

  const blocks: string[] = [];

  blocks.push(`### ${L.defTitle}`);
  if (wiki) {
    blocks.push(wiki.summary);
  } else if (st.definitions.length > 0) {
    blocks.push(st.definitions.slice(0, 3).join(' '));
  } else if (st.allClean.length > 0) {
    blocks.push(st.allClean.slice(0, 2).join(' '));
  } else {
    blocks.push(
      cleanConcepts.map((c) => L.conceptFocus(c)).join(' ') || L.conceptFocus(chapter.title)
    );
  }

  const ruleBullets = [...st.formulas, ...st.mechanisms, ...st.definitions].filter(
    (item, idx, arr) => arr.indexOf(item) === idx
  );
  if (ruleBullets.length > 0) {
    blocks.push(`### ${L.mechTitle}`);
    for (const pt of ruleBullets.slice(0, 16)) {
      blocks.push(`- ${pt}`);
    }
  }

  const practicalItems = [...st.examples, ...st.dataRows];
  if (practicalItems.length > 0) {
    blocks.push(`### ${L.dataTitle}`);
    for (const dr of practicalItems.slice(0, 18)) {
      blocks.push(`- ${dr}`);
    }
  }

  // Build clean, non-truncated synthesis table from genuine extracted statements
  const tableTerms =
    cleanConcepts.length > 0 ? cleanConcepts.slice(0, 4) : [chapter.title];
  const mechPool = [...st.formulas, ...st.mechanisms, ...st.definitions, ...st.allClean, ...st.dataRows];
  const exPool = [...st.examples, ...st.dataRows, ...st.allClean.slice(1)];
  const trapPool = [...st.traps, ...st.allClean.slice().reverse()];

  if (tableTerms.length > 0 && mechPool.length > 0) {
    blocks.push(`### ${L.tableTitle}`);
    blocks.push(L.tableHeader);
    blocks.push('| --- | --- | --- | --- |');
    for (let i = 0; i < tableTerms.length; i++) {
      const term = tableTerms[i].replace(/\|/g, '/');
      const rawMech =
        mechPool.find((m) => normalizeToken(m).includes(normalizeToken(term))) ||
        mechPool[i % mechPool.length] ||
        L.conceptFocus(term);
      const rawEx =
        exPool.find((e) => e !== rawMech && normalizeToken(e).includes(normalizeToken(term))) ||
        exPool.find((e) => e !== rawMech) ||
        L.defaultDataCase(term);
      const rawTrap =
        trapPool.find((tr) => tr !== rawMech && tr !== rawEx) ||
        L.verifyDomainCondition(term);

      const cellMech = tidyCompletePhrase(rawMech.replace(/\|/g, '/'), 170);
      const cellEx = tidyCompletePhrase(rawEx.replace(/\|/g, '/'), 160);
      const cellTrap = tidyCompletePhrase(rawTrap.replace(/\|/g, '/'), 160);
      blocks.push(`| **${term}** | ${cellMech} | ${cellEx} | ${cellTrap} |`);
    }
  }

  if (st.traps.length > 0) {
    blocks.push(`### ${L.trapTitle}`);
    for (const tr of st.traps.slice(0, 6)) {
      blocks.push(`- ${tr}`);
    }
  }

  return blocks.join('\n\n').trim();
}

/* ========================================================================== */
/* ÉTAPE A — DIAGNOSTIC & COURS STRUCTURÉ CHAPITRE PAR CHAPITRE               */
/* ========================================================================== */
function targetLanguageName(lang: LangCode): string {
  return lang === 'en' ? 'English' : lang === 'zh' ? '简体中文' : 'Français';
}

function buildFullCourseDigest(studyData: StudyDataset, maxChars = 16000): string {
  const chapters = studyData.chapters || [];
  if (chapters.length > 0) {
    const perChapterBudget = Math.max(900, Math.floor(maxChars / Math.min(12, chapters.length)));
    return chapters
      .map((ch, idx) => {
        const body = (ch.fullLesson || ch.sourceExcerpt || '').trim().slice(0, perChapterBudget);
        return `## ${idx + 1}. ${ch.title}\n${body}`;
      })
      .join('\n\n')
      .slice(0, maxChars);
  }
  return (studyData.generatedCourseContent || studyData.courseText || '').slice(0, maxChars);
}

export async function summarizeCourseWithSmartAI(
  studyData: StudyDataset,
  lang: LangCode,
  onChunk?: (chunk: string) => void
): Promise<{ summary: string; tier: SmartAiTier; providerLabel: string }> {
  const targetLang = targetLanguageName(lang);
  const digest = buildFullCourseDigest(studyData, 15000);
  const mem = getScopedLearningMemory(studyData.subject, studyData.chapters);

  const systemPrompt = [
    `You are an emeritus university professor and synthesis specialist for "${studyData.subject}".`,
    `MANDATORY LANGUAGE: Write your entire response strictly in ${targetLang}.`,
    'GOAL: Synthesize the ENTIRE course below — NOT isolated single-slide fragments.',
    'REQUIRED STRUCTURE (use clear Markdown headings and bullet points):',
    '1. **Idées directrices & Fil conducteur** (Guiding ideas linking all chapters together)',
    '2. **Formules, Lois & Relations chiffrées clés** (Exact equations, thresholds, or governing principles)',
    '3. **Mécanismes étape par étape** (Cause → effect mechanics and concrete workflows)',
    '4. **Pièges d’examen & Cas limites** (Classic mistakes, exceptions, and boundary conditions)',
    'NEGATIVE RULE: Never write "According to the document", "Based on the slide", or mention file names.',
  ].join('\n');

  const userPrompt = [
    `Subject: ${studyData.subject}`,
    `Chapters (${studyData.chapters.length}): ${studyData.chapters.map((c) => c.title).join(' | ')}`,
    mem.weakConcepts.length > 0
      ? `Student weak spots to clarify carefully: ${mem.weakConcepts.slice(0, 6).join(', ')}`
      : '',
    '',
    '--- FULL COURSE CONTENT ---',
    digest,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await runSmartAI(userPrompt, systemPrompt, {
    lang,
    source: 'study',
    onChunk,
    maxTokens: 1800,
    temperature: 0.3,
  });

  if (res.tier !== 'algorithmic' && res.text.trim()) {
    return {
      summary: res.text.trim(),
      tier: res.tier,
      providerLabel: res.providerLabel,
    };
  }

  // Tier 4 Algorithmic Multi-Chapter Synthesis (0 ms instant fallback)
  const atoms = collectChapterFacts(
    studyData.chapters || [],
    studyData.wikiKnowledge || [],
    mem.weakConcepts,
    lang
  );
  const formulas = atoms.filter((a) => a.kind === 'formula').slice(0, 5);
  const mechanisms = atoms.filter((a) => a.kind === 'mechanism' || a.kind === 'definition').slice(0, 6);
  const traps = atoms.filter((a) => a.kind === 'trap').slice(0, 5);
  const chapterGuide = (studyData.chapters || [])
    .slice(0, 8)
    .map((ch, idx) => `- **${idx + 1}. ${ch.title}** (${ch.concepts.slice(0, 3).join(', ') || studyData.subject})`)
    .join('\n');

  const headings =
    lang === 'en'
      ? {
          title: `### Comprehensive Course Synthesis — ${studyData.subject}`,
          guide: '#### 1. Guiding Ideas & Course Architecture',
          formula: '#### 2. Key Formulas, Rules & Quantitative Benchmarks',
          mech: '#### 3. Core Mechanisms & Causal Logic',
          trap: '#### 4. Classic Exam Traps & Boundary Cases',
          emptyFormula: '- Review quantitative definitions and thresholds across each chapter.',
          emptyTrap: '- Watch out for polarity inversions (buyer vs. seller, fixed vs. floating, right vs. obligation).',
        }
      : lang === 'zh'
        ? {
            title: `### 课程全局结构化总结 — ${studyData.subject}`,
            guide: '#### 1. 核心主线与知识框架',
            formula: '#### 2. 关键公式、定律与量化标准',
            mech: '#### 3. 核心运作机制与因果链条',
            trap: '#### 4. 常见考试陷阱与边界条件',
            emptyFormula: '- 重点核对各章节中的量化关系、盈亏平衡点与关键假设。',
            emptyTrap: '- 注意区分易混淆方向（买方与卖方、固定与浮动、权利与义务）。',
          }
        : {
            title: `### Synthèse Complète du Cours — ${studyData.subject}`,
            guide: '#### 1. Idées directrices & Fil conducteur',
            formula: '#### 2. Formules, Lois & Relations chiffrées clés',
            mech: '#### 3. Mécanismes fondamentaux étape par étape',
            trap: '#### 4. Pièges d’examen & Cas limites',
            emptyFormula: '- Vérifiez les relations quantitatives, seuils et paramètres propres à chaque chapitre.',
            emptyTrap: '- Attention aux inversions classiques (acheteur vs vendeur, fixe vs variable, droit vs obligation).',
          };

  const algoSummary = [
    headings.title,
    '',
    headings.guide,
    chapterGuide || `- **${studyData.subject}**`,
    '',
    headings.formula,
    formulas.length > 0 ? formulas.map((f) => `- **${f.concept}** : ${f.fact}`).join('\n') : headings.emptyFormula,
    '',
    headings.mech,
    mechanisms.length > 0
      ? mechanisms.map((m) => `- **${m.concept}** (${m.chapterTitle}) : ${m.fact}`).join('\n')
      : studyData.summaryBlocks.slice(0, 4).map((b) => `- **${b.title}** : ${b.content}`).join('\n'),
    '',
    headings.trap,
    traps.length > 0 ? traps.map((tr) => `- **${tr.concept}** : ${tr.fact}`).join('\n') : headings.emptyTrap,
  ].join('\n');

  return {
    summary: algoSummary,
    tier: 'algorithmic',
    providerLabel: res.providerLabel,
  };
}

export async function prepareStudyKnowledgeBase(
  subject: string,
  sourceFiles: string[],
  rawSourceText: string,
  lang: LangCode,
  forcedDocType?: StudyDocType,
  normalizedDocs?: Array<{ name: string; format: string; charCount: number }>
): Promise<PreparedKnowledgeBase> {
  const rawSubject =
    subject.trim() ||
    sourceFiles[0]?.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ') ||
    (lang === 'en' ? 'Study Session' : lang === 'zh' ? '课程复习' : 'Révision de Cours');
  const effectiveSubject = localizeAcademicText(cleanThemeHeading(rawSubject) || rawSubject, lang);

  registerStudySubject(effectiveSubject);
  const classified = classifyStudyDocument(rawSourceText, effectiveSubject);
  const docType: StudyDocType = forcedDocType ?? classified.docType;
  const detectedThemes =
    classified.detectedThemes.length > 0
      ? classified.detectedThemes.map((th) => localizeAcademicText(th, lang))
      : [effectiveSubject];

  let chapters = segmentNormalizedCorpusIntoChapters(
    rawSourceText,
    effectiveSubject,
    detectedThemes,
    sourceFiles,
    lang
  );

  const memoryContext = buildLearningMemoryPromptContext(
    getScopedLearningMemory(effectiveSubject, chapters),
    lang
  );

  // 1. Cascade IA 4 niveaux (Cloud BYOK -> Ollama Local -> WebLLM WebGPU)
  try {
    const targetLanguage = targetLanguageName(lang);
    const systemPrompt = [
      `You are an emeritus university professor writing in ${targetLanguage}.`,
      `Write ALL chapter titles, concepts, rules, formulas, mechanisms, examples, and exam traps strictly in ${targetLanguage}. Leave ZERO residual words from any other language.`,
      'NEVER mention "uploaded document", "slide", "syllabus", "table of contents", or "excerpt". Write directly as an authoritative textbook.',
      docType === 'SYLLABUS_OR_SLIDES'
        ? 'SYLLABUS/SLIDES MODE: Expand each listed theme into complete academic explanations, equations, and mechanisms. NEVER produce meta-commentary about the outline or slide count.'
        : 'FULL COURSE MODE: Synthesize every section deeply without table pipe artifacts.',
      'Return valid JSON matching: { "chapters": [{ "title": string, "fullLesson": string, "concepts": string[] }] }.',
    ].join('\n');

    const userPrompt = [
      `Subject: ${effectiveSubject}`,
      `DocType: ${docType}`,
      memoryContext ? `Student Profile:\n${memoryContext}` : '',
      'Chapters to synthesize:',
      chapters
        .map((c, i) => `### ${i + 1}. ${c.title}\n${c.sourceExcerpt.slice(0, 3800)}`)
        .join('\n\n'),
    ]
      .filter(Boolean)
      .join('\n');

    const aiRes = await runSmartAiJson<{
      chapters?: Array<{ title: string; fullLesson: string; concepts?: string[] }>;
      generatedCourseContent?: string;
    }>(userPrompt, systemPrompt, { lang, source: 'study', maxTokens: 2400 });

    if (aiRes?.data && Array.isArray(aiRes.data.chapters) && aiRes.data.chapters.length > 0) {
      chapters = aiRes.data.chapters.map((aiCh, idx) => {
        const prev = chapters[idx];
        const chapterPrefix =
          lang === 'en' ? 'Chapter' : lang === 'zh' ? '第' : 'Chapitre';
        const fallbackTitle =
          lang === 'zh' ? `第 ${idx + 1} 章` : `${chapterPrefix} ${idx + 1}`;
        return {
          id: prev?.id || `ch_${idx + 1}`,
          title: aiCh.title || prev?.title || fallbackTitle,
          sourceDoc: prev?.sourceDoc || sourceFiles[0] || effectiveSubject,
          sourceExcerpt: prev?.sourceExcerpt || aiCh.fullLesson,
          fullLesson: aiCh.fullLesson,
          questionHistory: prev?.questionHistory ?? [],
          concepts:
            Array.isArray(aiCh.concepts) && aiCh.concepts.length > 0
              ? aiCh.concepts
              : prev?.concepts || [aiCh.title],
        };
      });
      const finalCourse =
        aiRes.data.generatedCourseContent?.trim() ||
        [
          `# ${effectiveSubject}`,
          '',
          ...chapters.flatMap((c) => [`## ${c.title}`, c.fullLesson, '']),
        ]
          .join('\n')
          .trim();

      return {
        subject: effectiveSubject,
        docType,
        detectedThemes: chapters.map((c) => c.title),
        chapters,
        generatedCourseContent: finalCourse,
        generatedMode: 'ai',
        wikiKnowledge: [],
        normalizedDocs,
      };
    }
  } catch {
    // Fall back seamlessly to Wikipedia-enriched chapter-by-chapter synthesis (Tier 4)
  }

  // 2. Autonomous Wikipedia (domain-filtered) + Deep Localized Chapter Synthesis
  const wikiKnowledge = await fetchWikipediaKnowledge(
    chapters.map((c) => c.title),
    effectiveSubject,
    lang,
    chapters
  );

  const findWiki = (title: string): StudyWikiKnowledgeItem | undefined => {
    const norm = normalizeToken(cleanThemeHeading(title));
    if (!norm || norm.length < 4) return undefined;
    const first = norm.split(/\s+/)[0] || norm;
    return wikiKnowledge.find(
      (w) =>
        normalizeToken(w.topic) === norm ||
        normalizeToken(w.title).includes(norm) ||
        (first.length >= 4 && normalizeToken(w.title).includes(first))
    );
  };

  chapters = chapters.map((ch) => ({
    ...ch,
    title: localizeAcademicText(ch.title, lang),
    fullLesson: buildDenseChapterLessonMarkdown(
      ch,
      effectiveSubject,
      findWiki(ch.title),
      lang
    ),
  }));

  const generatedCourseContent = [
    `# ${effectiveSubject}`,
    '',
    ...chapters.flatMap((ch) => [`## ${ch.title}`, ch.fullLesson, '']),
  ]
    .join('\n')
    .trim();

  return {
    subject: effectiveSubject,
    docType,
    detectedThemes: chapters.map((c) => c.title),
    chapters,
    generatedCourseContent,
    generatedMode: 'local',
    wikiKnowledge,
    normalizedDocs,
  };
}

/* ========================================================================== */
/* MOTEUR LOCAL MASSIF, CIBLÉ PAR CHAPITRE & INFINIMENT RENOUVELABLE          */
/* ========================================================================== */
interface FactAtom {
  chapterId: string;
  chapterTitle: string;
  concept: string;
  fact: string;
  kind: 'formula' | 'example' | 'trap' | 'definition' | 'mechanism';
  isWeakPriority: boolean;
}

function classifySentenceCategory(sentence: string, idx: number): StudyColorCategory {
  const low = normalizeToken(sentence);
  if (
    /[=+\-*/%]|\b(19\d\d|20\d\d|18\d\d)\b|\b(formule|theoreme|loi|equation|ratio|article|alinea|formula|theorem|law|principle|date|hypothese|variable|seuil|breakeven)\b|公式|定理|定律/.test(
      low
    )
  ) {
    return 'formula';
  }
  if (
    /\b(piege|attention|exception|cependant|toutefois|neanmoins|erreur|confondre|limite|risque|trap|pitfall|except|however|although|whereas|limitation|vigilance)\b|注意|陷阱|例外|局限|误区/.test(
      low
    )
  ) {
    return 'trap';
  }
  if (
    /\b(exemple|par exemple|cas|illustration|application|notamment|example|such as|instance|used in|pratique)\b|例如|案例|举例|应用|实战/.test(
      low
    )
  ) {
    return 'example';
  }
  const cycle: StudyColorCategory[] = ['definition', 'formula', 'example', 'trap'];
  return cycle[idx % cycle.length];
}

function buildContrastDistractor(rightFact: string, concept: string, lang: LangCode, variant: number): string {
  // Create domain-authentic contrast statements by inverting key polarity pairs when the corpus is small
  const inversions: Array<[RegExp, string, string]> =
    lang === 'en'
      ? [
          [/\bbuyer\b/gi, 'buyer', 'seller'],
          [/\blong\b/gi, 'long', 'short'],
          [/\bcall\b/gi, 'call', 'put'],
          [/\bincreases\b/gi, 'increases', 'decreases'],
          [/\bfixed\b/gi, 'fixed', 'floating'],
          [/\bobligation\b/gi, 'right without obligation', 'mandatory obligation'],
        ]
      : lang === 'zh'
        ? [
            [/买方/g, '买方', '卖方'],
            [/多头/g, '多头', '空头'],
            [/看涨/g, '看涨', '看跌'],
            [/上升|增加/g, '上升', '下降'],
            [/固定利率/g, '固定利率', '浮动利率'],
          ]
        : [
            [/\bacheteur\b/gi, 'acheteur', 'vendeur'],
            [/\bposition acheteuse\b/gi, 'position acheteuse', 'position vendeuse'],
            [/\boption d’achat\b/gi, 'option d’achat', 'option de vente'],
            [/\baugmente\b/gi, 'augmente', 'diminue'],
            [/\btaux fixe\b/gi, 'taux fixe', 'taux variable'],
            [/\bsupérieur à\b/gi, 'supérieur à', 'inférieur à'],
            [/\bX \+ α\b/g, 'X + α', 'X - α'],
            [/\bX - β\b/g, 'X - β', 'X + β'],
            [/\bdroit,?\s*(?:mais\s*)?(?:et\s*)?non l’obligation\b/gi, 'droit sans obligation', 'obligation ferme et irrévocable'],
          ];

  for (const [rx, a, b] of inversions) {
    if (rx.test(rightFact)) {
      const inverted = rightFact.replace(rx, (m) =>
        m.toLowerCase() === a.toLowerCase() ? b : a
      );
      if (normalizeToken(inverted) !== normalizeToken(rightFact)) {
        return tidyCompletePhrase(inverted, 165);
      }
    }
  }

  const fallbacks =
    lang === 'en'
      ? [
          `For ${concept}, payoff direction is reversed regardless of contract maturity.`,
          `${concept} imposes an unconditional exercise obligation even when out of the money.`,
          `${concept} removes all counterparty and basis risk without margin collateral.`,
        ]
      : lang === 'zh'
        ? [
            `无论合约是否处于实值状态，“${concept}”都强制要求立即履约交割。`,
            `“${concept}”无需保证金制度即可自动完全消除基差风险与对手方违约风险。`,
            `在“${concept}”机制下，多头与空头的盈亏方向与标的资产价格走势完全无关。`,
          ]
        : [
            `Dans le cadre de « ${concept} », l’exercice est obligatoire même lorsque le contrat est en dehors de la monnaie.`,
            `« ${concept} » supprime intégralement le risque de base et le risque de contrepartie sans aucun appel de marge.`,
            `Pour « ${concept} », le sens de variation du gain est strictement identique pour l’acheteur et pour le vendeur.`,
          ];
  return fallbacks[variant % fallbacks.length];
}

function collectChapterFacts(
  chapters: StudyChapter[],
  wikiKnowledge: StudyWikiKnowledgeItem[],
  weakConcepts: string[],
  lang: LangCode = 'fr'
): FactAtom[] {
  const weakNorm = weakConcepts.map((w) => normalizeToken(w)).filter((w) => w.length >= 3);
  const atoms: FactAtom[] = [];
  const seenFacts = new Set<string>();

  const isWeak = (text: string) => {
    const low = normalizeToken(text);
    return weakNorm.some((w) => low.includes(w));
  };

  for (const ch of chapters) {
    // Extract strictly from clean, non-table statements in sourceExcerpt and clean non-table sentences of fullLesson
    const st = extractCleanChapterStatements(
      `${ch.sourceExcerpt}\n${ch.fullLesson}`,
      ch.title,
      lang
    );

    const pushItem = (
      text: string,
      kind: FactAtom['kind']
    ) => {
      const clean = tidyCompletePhrase(text.replace(/\*\*/g, ''), 220);
      if (!clean || isIncompleteFragment(clean)) return;
      const norm = normalizeToken(clean);
      if (seenFacts.has(norm)) return;
      seenFacts.add(norm);

      const cleanConcepts = ch.concepts
        .map((c) => localizeAcademicText(c, lang))
        .filter((c) => isConceptualTitle(c));
      const matchedConcept =
        cleanConcepts.find((c) => normalizeToken(clean).includes(normalizeToken(c))) ||
        cleanConcepts[0] ||
        ch.title;

      atoms.push({
        chapterId: ch.id,
        chapterTitle: ch.title,
        concept: matchedConcept,
        fact: clean,
        kind,
        isWeakPriority: isWeak(`${ch.title} ${matchedConcept} ${clean}`),
      });
    };

    for (const f of st.formulas) pushItem(f, 'formula');
    for (const e of st.examples) pushItem(e, 'example');
    for (const t of st.traps) pushItem(t, 'trap');
    for (const d of st.definitions) pushItem(d, 'definition');
    for (const m of st.mechanisms) pushItem(m, 'mechanism');
    for (const r of st.dataRows) pushItem(r, 'example');
  }

  for (const wk of wikiKnowledge) {
    for (const s of splitSentences(wk.summary)) {
      const localized = localizeAcademicText(s, lang);
      const clean = tidyCompletePhrase(localized, 220);
      const norm = normalizeToken(clean);
      if (!clean || isIncompleteFragment(clean) || seenFacts.has(norm)) continue;
      seenFacts.add(norm);
      atoms.push({
        chapterId: chapters[0]?.id || 'ch_1',
        chapterTitle: chapters[0]?.title || wk.topic,
        concept: wk.title,
        fact: clean,
        kind: 'definition',
        isWeakPriority: isWeak(`${wk.title} ${clean}`),
      });
    }
  }

  // Sort weak concepts first so spaced repetition naturally surfaces gaps
  return atoms.sort((a, b) => Number(b.isWeakPriority) - Number(a.isWeakPriority));
}

function buildNaturalQcmQuestion(atom: FactAtom, lang: LangCode): string {
  const { concept, chapterTitle, kind } = atom;
  if (lang === 'en') {
    if (kind === 'formula') {
      return `In "${chapterTitle}", which formula or quantitative relationship accurately defines "${concept}"?`;
    }
    if (kind === 'example') {
      return `In "${chapterTitle}", which concrete case or numerical application accurately illustrates "${concept}"?`;
    }
    if (kind === 'trap') {
      return `In "${chapterTitle}", which risk condition or limitation must be checked regarding "${concept}"?`;
    }
    return `In "${chapterTitle}", which statement accurately describes how "${concept}" works?`;
  }
  if (lang === 'zh') {
    if (kind === 'formula') {
      return `在《${chapterTitle}》中，下列哪项公式或量化关系准确刻画了“${concept}”？`;
    }
    if (kind === 'example') {
      return `关于《${chapterTitle}》中的“${concept}”，哪项实战示例或数值应用表述正确？`;
    }
    if (kind === 'trap') {
      return `在《${chapterTitle}》中，分析“${concept}”时必须注意哪项风险或约束条件？`;
    }
    return `在《${chapterTitle}》中，哪项表述准确阐释了“${concept}”的运作机制？`;
  }
  if (kind === 'formula') {
    return `Dans « ${chapterTitle} », quelle formule ou relation chiffrée caractérise exactement « ${concept} » ?`;
  }
  if (kind === 'example') {
    return `Dans « ${chapterTitle} », quel exemple chiffré ou cas pratique illustre exactement « ${concept} » ?`;
  }
  if (kind === 'trap') {
    return `Dans « ${chapterTitle} », quel risque ou point de vigilance critique faut-il vérifier à propos de « ${concept} » ?`;
  }
  return `Dans « ${chapterTitle} », quel énoncé décrit fidèlement le mécanisme de « ${concept} » ?`;
}

function generateLocalBatchItems(params: {
  module: 'qcm' | 'open' | 'flashcards' | 'exam' | 'feynman' | 'summary';
  subject: string;
  chapters: StudyChapter[];
  wikiKnowledge: StudyWikiKnowledgeItem[];
  count: number;
  excludeSet: Set<string>;
  difficulty: AdaptiveDifficulty;
  weakConcepts: string[];
  lang: LangCode;
  seedOffset?: number;
}) {
  const {
    module,
    subject,
    chapters,
    wikiKnowledge,
    count,
    excludeSet,
    difficulty,
    weakConcepts,
    lang,
    seedOffset = 0,
  } = params;

  const atoms = collectChapterFacts(chapters, wikiKnowledge, weakConcepts, lang);
  const fallbackFact =
    lang === 'en'
      ? `Mastering ${subject} requires linking contract mechanics, payoff profiles, and risk exposure.`
      : lang === 'zh'
        ? `掌握《${subject}》需要准确理解合约机制、收益特征与风险敞口之间的关系。`
        : `La maîtrise de « ${subject} » repose sur l’articulation entre mécanismes contractuels, profils de gain et exposition au risque.`;
  const safeAtoms: FactAtom[] =
    atoms.length > 0
      ? atoms
      : [
          {
            chapterId: chapters[0]?.id || 'ch_1',
            chapterTitle: chapters[0]?.title || subject,
            concept: subject,
            fact: fallbackFact,
            kind: 'definition',
            isWeakPriority: false,
          },
        ];

  const allFactsPool = safeAtoms.map((a) => tidyCompletePhrase(a.fact, 165));
  const seedBase = seedOffset + excludeSet.size;

  const openStems = {
    fr: [
      (c: string, ch: string) =>
        `Dans le chapitre « ${ch} », expliquez précisément le fonctionnement de « ${c} » et illustrez-le par un exemple chiffré ou concret.`,
      (c: string, ch: string) =>
        `Analysez les mécanismes clés, la formule éventuelle et les principaux risques liés à « ${c} » dans « ${ch} ».`,
      (c: string, ch: string) =>
        `Comparez les effets et les conditions d’application de « ${c} » dans « ${ch} » en précisant les erreurs fréquentes à éviter.`,
    ],
    en: [
      (c: string, ch: string) =>
        `In "${ch}", explain how "${c}" operates and illustrate it with a concrete or numerical example.`,
      (c: string, ch: string) =>
        `Analyze the core mechanism, relevant formula, and primary risks associated with "${c}" in "${ch}".`,
      (c: string, ch: string) =>
        `Contrast the conditions of validity and practical implications of "${c}" in "${ch}".`,
    ],
    zh: [
      (c: string, ch: string) =>
        `在《${ch}》中，请详细阐述“${c}”的运作机制，并结合具体或量化示例加以说明。`,
      (c: string, ch: string) =>
        `请分析《${ch}》中“${c}”的核心公式、传导逻辑以及最主要的风险点。`,
      (c: string, ch: string) =>
        `请说明“${c}”在《${ch}》中的适用前提与实战影响，并指出常见误区。`,
    ],
  }[lang];

  const pickFreshAtom = (idx: number, buildText: (atom: FactAtom, variant: number) => string) => {
    for (let attempt = 0; attempt < Math.max(24, safeAtoms.length * 2); attempt++) {
      const atomIdx = (idx + seedBase + attempt) % safeAtoms.length;
      const variant = Math.floor((idx + seedBase + attempt) / Math.max(1, safeAtoms.length)) + 1;
      const atom = safeAtoms[atomIdx];
      const text = buildText(atom, variant);
      if (!excludeSet.has(normalizeToken(text))) {
        excludeSet.add(normalizeToken(text));
        return { atom, text, variant };
      }
    }
    const fallbackAtom = safeAtoms[(idx + seedBase) % safeAtoms.length];
    const uniqueNum = seedBase + idx + 1;
    const text = buildText(fallbackAtom, uniqueNum);
    excludeSet.add(normalizeToken(text));
    return { atom: fallbackAtom, text, variant: uniqueNum };
  };

  if (module === 'qcm' || module === 'exam') {
    const out: StudyQcmQuestion[] = [];
    for (let i = 0; i < count; i++) {
      const picked = pickFreshAtom(i, (atom) => buildNaturalQcmQuestion(atom, lang));
      const rightAnswer = tidyCompletePhrase(picked.atom.fact, 165);
      const rightNorm = normalizeToken(rightAnswer);

      // Prefer distinct facts from other concepts/chapters as credible distractors
      const otherFacts = allFactsPool.filter((f) => {
        const fn = normalizeToken(f);
        return (
          fn !== rightNorm &&
          !fn.includes(rightNorm.slice(0, 40)) &&
          !rightNorm.includes(fn.slice(0, 40))
        );
      });

      const distractors: string[] = [];
      for (let d = 0; d < otherFacts.length && distractors.length < 3; d++) {
        const candidate = otherFacts[(i * 2 + d + seedBase) % otherFacts.length];
        if (candidate && !distractors.some((ex) => normalizeToken(ex) === normalizeToken(candidate))) {
          distractors.push(candidate);
        }
      }
      let contrastIdx = 0;
      while (distractors.length < 3) {
        const inv = buildContrastDistractor(rightAnswer, picked.atom.concept, lang, contrastIdx + i);
        contrastIdx++;
        if (
          normalizeToken(inv) !== rightNorm &&
          !distractors.some((ex) => normalizeToken(ex) === normalizeToken(inv))
        ) {
          distractors.push(inv);
        }
        if (contrastIdx > 6) break;
      }

      const correctIdx = (i + seedBase) % 4;
      const opts = [...distractors.slice(0, 3)];
      opts.splice(Math.min(correctIdx, opts.length), 0, rightAnswer);
      const finalCorrectIdx = opts.indexOf(rightAnswer);

      const formulaLine =
        /[=+\-*/^∑√]|(?:ratio|taux|formule|formula|règle|rule|loi|law|condition)/i.test(picked.atom.fact)
          ? picked.atom.fact
          : `${picked.atom.concept} (${picked.atom.chapterTitle})`;

      const intuitiveText =
        lang === 'en'
          ? `Understanding "${picked.atom.concept}" links directly to ${picked.atom.chapterTitle}: ${rightAnswer}`
          : lang === 'zh'
            ? `理解「${picked.atom.concept}」需结合《${picked.atom.chapterTitle}》的核心逻辑：${rightAnswer}`
            : `La réponse s'explique par le mécanisme de « ${picked.atom.concept} » dans ${picked.atom.chapterTitle} : ${rightAnswer}`;

      const distractorReasons = opts.slice(0, 4).map((optText, oIdx) => {
        if (oIdx === finalCorrectIdx) {
          return lang === 'en'
            ? `Correct proposition: directly matches ${picked.atom.concept}.`
            : lang === 'zh'
              ? `正确选项：准确对应「${picked.atom.concept}」的核心定义与机制。`
              : `Bonne réponse : correspond exactement au mécanisme de « ${picked.atom.concept} ».`;
        }
        return lang === 'en'
          ? `Incorrect distractor: "${optText.slice(0, 65)}" reverses a condition or mixes up another concept from the syllabus.`
          : lang === 'zh'
            ? `干扰项错误：「${optText.slice(0, 45)}」混淆了适用条件或与其他章节概念相悖。`
            : `Piège fréquent : « ${optText.slice(0, 65)} » inverse une condition d’application ou confond avec une autre notion du chapitre.`;
      });

      out.push({
        id: `${module}_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
        question: picked.text,
        options: opts.slice(0, 4),
        correctIndex: finalCorrectIdx,
        explanation: `${picked.atom.chapterTitle} — ${picked.atom.fact}`,
        intuitiveExplanation: intuitiveText,
        keyFormulaOrMechanism: formulaLine,
        distractorReasons,
        conceptTag: picked.atom.concept,
        chapterId: picked.atom.chapterId,
        chapterTitle: picked.atom.chapterTitle,
        difficultyTag: difficulty,
      });
    }
    return { qcmQuestions: out };
  }

  if (module === 'open') {
    const out: StudyOpenQuestion[] = [];
    for (let i = 0; i < count; i++) {
      const picked = pickFreshAtom(i, (atom, v) =>
        openStems[(i + v) % openStems.length](atom.concept, atom.chapterTitle)
      );
      const chap = chapters.find((c) => c.id === picked.atom.chapterId) || chapters[0];
      const expectedConcepts = Array.from(
        new Set([
          picked.atom.concept,
          ...(chap?.concepts || []).map((c) => localizeAcademicText(c, lang)),
        ])
      )
        .filter((c) => isConceptualTitle(c))
        .slice(0, 5);

      out.push({
        id: `open_${Date.now()}_${i}`,
        question: picked.text,
        expectedConcepts: expectedConcepts.length > 0 ? expectedConcepts : [picked.atom.concept],
        hint: picked.atom.fact,
        chapterId: picked.atom.chapterId,
        chapterTitle: picked.atom.chapterTitle,
        difficultyTag: difficulty,
      });
    }
    return { openQuestions: out };
  }

  if (module === 'flashcards') {
    const out: StudyFlashcard[] = [];
    for (let i = 0; i < count; i++) {
      const picked = pickFreshAtom(i, (atom) =>
        lang === 'en'
          ? `${atom.concept} (${atom.chapterTitle})`
          : lang === 'zh'
            ? `${atom.concept}（${atom.chapterTitle}）`
            : `${atom.concept} — ${atom.chapterTitle}`
      );
      out.push({
        id: `fc_${Date.now()}_${i}`,
        front: picked.text,
        back: picked.atom.fact,
        mastered: false,
        chapterId: picked.atom.chapterId,
        chapterTitle: picked.atom.chapterTitle,
      });
    }
    return { flashcards: out };
  }

  if (module === 'feynman') {
    const out: StudyDataset['feynmanConcepts'] = [];
    for (let i = 0; i < count; i++) {
      const picked = pickFreshAtom(i, (atom, v) =>
        v > 1 ? `${atom.concept} (${atom.chapterTitle})` : atom.concept
      );
      out.push({
        id: `feyn_${Date.now()}_${i}`,
        title: picked.text,
        context: picked.atom.fact,
        chapterId: picked.atom.chapterId,
        chapterTitle: picked.atom.chapterTitle,
      });
    }
    return { feynmanConcepts: out };
  }

  // Summary blocks
  const cats: StudyColorCategory[] = ['definition', 'formula', 'example', 'trap'];
  const out: StudySummaryBlock[] = [];
  for (let i = 0; i < count; i++) {
    const picked = pickFreshAtom(i, (atom) =>
      `${atom.concept} · ${atom.chapterTitle}`
    );
    const cat = classifySentenceCategory(picked.atom.fact, i) || cats[i % 4];
    out.push({
      id: `sum_${Date.now()}_${i}`,
      category: cat,
      title: picked.text,
      content: picked.atom.fact,
      chapterId: picked.atom.chapterId,
      chapterTitle: picked.atom.chapterTitle,
    });
  }
  return { summaryBlocks: out };
}

function appendHistoryToChapters(
  chapters: StudyChapter[],
  targetChapterId: string | 'all',
  newPrompts: string[]
): StudyChapter[] {
  if (newPrompts.length === 0) return chapters;
  return chapters.map((ch) => {
    if (targetChapterId !== 'all' && ch.id !== targetChapterId) return ch;
    const merged = Array.from(new Set([...ch.questionHistory, ...newPrompts])).slice(-150);
    return { ...ch, questionHistory: merged };
  });
}

function buildLocalModulesFromGeneratedCourse(
  kb: PreparedKnowledgeBase,
  sourceFiles: string[],
  rawSourceText: string,
  lang: LangCode,
  seedOffset = 0
): StudyDataset {
  const topic = kb.subject;
  const chapters = kb.chapters.length > 0
    ? kb.chapters
    : segmentNormalizedCorpusIntoChapters(rawSourceText, topic, kb.detectedThemes, sourceFiles, lang);
  const mem = getScopedLearningMemory(topic, chapters);

  const excludeSet = new Set<string>();

  const sumRes = generateLocalBatchItems({
    module: 'summary',
    subject: topic,
    chapters,
    wikiKnowledge: kb.wikiKnowledge,
    count: Math.min(16, Math.max(8, chapters.length * 2)),
    excludeSet,
    difficulty: mem.difficulty,
    weakConcepts: mem.weakConcepts,
    lang,
    seedOffset,
  });

  const qcmRes = generateLocalBatchItems({
    module: 'qcm',
    subject: topic,
    chapters,
    wikiKnowledge: kb.wikiKnowledge,
    count: 10,
    excludeSet,
    difficulty: mem.difficulty,
    weakConcepts: mem.weakConcepts,
    lang,
    seedOffset,
  });

  const openRes = generateLocalBatchItems({
    module: 'open',
    subject: topic,
    chapters,
    wikiKnowledge: kb.wikiKnowledge,
    count: 6,
    excludeSet,
    difficulty: mem.difficulty,
    weakConcepts: mem.weakConcepts,
    lang,
    seedOffset,
  });

  const flashRes = generateLocalBatchItems({
    module: 'flashcards',
    subject: topic,
    chapters,
    wikiKnowledge: kb.wikiKnowledge,
    count: 12,
    excludeSet,
    difficulty: mem.difficulty,
    weakConcepts: mem.weakConcepts,
    lang,
    seedOffset,
  });

  const examQcmRes = generateLocalBatchItems({
    module: 'exam',
    subject: topic,
    chapters,
    wikiKnowledge: kb.wikiKnowledge,
    count: 10,
    excludeSet,
    difficulty: mem.difficulty,
    weakConcepts: mem.weakConcepts,
    lang,
    seedOffset: seedOffset + 7,
  });

  const feynRes = generateLocalBatchItems({
    module: 'feynman',
    subject: topic,
    chapters,
    wikiKnowledge: kb.wikiKnowledge,
    count: Math.min(6, Math.max(4, chapters.length)),
    excludeSet,
    difficulty: mem.difficulty,
    weakConcepts: mem.weakConcepts,
    lang,
    seedOffset,
  });

  const openQuestions = openRes.openQuestions || [];
  const examShort: StudyExamShortQuestion[] = openQuestions.slice(0, 3).map((oq, idx) => ({
    id: `exam_short_${idx + 1}`,
    question: oq.question,
    expectedConcepts: oq.expectedConcepts,
    chapterId: oq.chapterId,
    chapterTitle: oq.chapterTitle,
  }));

  const qcmQuestions = qcmRes.qcmQuestions || [];
  const initialPrompts = [
    ...qcmQuestions.map((q) => q.question),
    ...openQuestions.map((q) => q.question),
  ];

  const updatedChapters = appendHistoryToChapters(chapters, 'all', initialPrompts);

  return {
    subject: topic,
    activeLang: lang,
    sourceFiles,
    courseText: rawSourceText,
    generatedCourseContent: kb.generatedCourseContent,
    generatedMode: kb.generatedMode,
    docType: kb.docType,
    detectedThemes: updatedChapters.map((c) => c.title),
    detectedChapters: updatedChapters.map((c) => c.title),
    chapters: updatedChapters,
    normalizedDocs: kb.normalizedDocs,
    wikiKnowledge: kb.wikiKnowledge,
    summaryBlocks: sumRes.summaryBlocks || [],
    qcmQuestions,
    openQuestions,
    flashcards: flashRes.flashcards || [],
    examQcm: examQcmRes.qcmQuestions || [],
    examShort,
    feynmanConcepts: feynRes.feynmanConcepts || [],
  };
}

function sanitizeStudyOutputText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .split(/\r?\n/)
    .filter((line) => !/^\s*\|.*\|\s*$/.test(line) && !/^\s*\|?[-:\s|]{3,}\|?\s*$/.test(line))
    .join('\n')
    .replace(/\|+/g, ' ')
    .replace(
      /\b(?:selon le document(?: fourni| importé)?|d'après (?:le document|la diapositive|le syllabus)|dans (?:le document|ce syllabus|cette diapositive)|according to (?:the )?(?:document|slide|syllabus|excerpt)|based on the (?:uploaded )?(?:document|slides?)|in the (?:uploaded )?slide)\s*[,:]?\s*/gi,
      ''
    )
    .replace(/(?:根据(?:上传的)?(?:文档|幻灯片|教学大纲)|在(?:幻灯片|大纲)中)[，,:：]?\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidPedagogicalQcmItem(
  q: { question?: string; options?: string[] },
  docType?: StudyDocType
): boolean {
  const question = sanitizeStudyOutputText(q?.question);
  if (question.length < 14 || question.includes('|')) return false;
  if (
    docType === 'SYLLABUS_OR_SLIDES' &&
    /\b(combien de chapitres?|quel est l'ordre|ordre du plan|structure du syllabus|dans le sommaire|how many chapters?|syllabus structure|course outline order|in the table of contents)\b|课程大纲|有多少章|目录顺序/i.test(
      question
    )
  ) {
    return false;
  }
  const opts = Array.isArray(q?.options)
    ? q.options.map((o) => sanitizeStudyOutputText(o)).filter(Boolean)
    : [];
  if (opts.length < 4) return false;
  const hollowRx =
    /^(?:[A-D]|toutes? les r[ée]ponses|aucune de ces r[ée]ponses|all of the above|none of the above|以上皆是|以上皆非)$/i;
  if (opts.some((o) => o.length < 3 || hollowRx.test(o) || o.includes('|'))) {
    return false;
  }
  return new Set(opts.map((o) => normalizeToken(o))).size >= 4;
}

function hydrateAiDatasetFromCourse(
  raw: Partial<StudyDataset>,
  kb: PreparedKnowledgeBase,
  sourceFiles: string[],
  rawSourceText: string,
  lang: LangCode
): StudyDataset {
  const fallback = buildLocalModulesFromGeneratedCourse(
    kb,
    sourceFiles,
    rawSourceText,
    lang
  );
  const validCat = new Set<StudyColorCategory>([
    'definition',
    'formula',
    'example',
    'trap',
  ]);
  const mem = getScopedLearningMemory(kb.subject, kb.chapters);

  const cleanedSummary = Array.isArray(raw.summaryBlocks)
    ? raw.summaryBlocks
        .map((b, i) => ({
          id: `sum_ai_${i}_${Date.now()}`,
          category: validCat.has(b.category) ? b.category : ('definition' as StudyColorCategory),
          title:
            sanitizeStudyOutputText(b.title) ||
            fallback.summaryBlocks[0]?.title ||
            (lang === 'zh' ? '要点' : 'Note'),
          content: sanitizeStudyOutputText(b.content),
        }))
        .filter((b) => b.content.length >= 12)
    : [];

  const summaryBlocks: StudySummaryBlock[] =
    cleanedSummary.length > 0 ? cleanedSummary : fallback.summaryBlocks;

  const cleanedQcm = Array.isArray(raw.qcmQuestions)
    ? raw.qcmQuestions
        .filter((q) => isValidPedagogicalQcmItem(q, kb.docType))
        .map((q, i) => ({
          id: `qcm_ai_${i}_${Date.now()}`,
          question: sanitizeStudyOutputText(q.question),
          options: q.options.slice(0, 4).map((o) => sanitizeStudyOutputText(o)),
          correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
          explanation: sanitizeStudyOutputText(q.explanation) || '',
          intuitiveExplanation: q.intuitiveExplanation
            ? sanitizeStudyOutputText(q.intuitiveExplanation)
            : undefined,
          keyFormulaOrMechanism: q.keyFormulaOrMechanism
            ? sanitizeStudyOutputText(q.keyFormulaOrMechanism)
            : undefined,
          distractorReasons: Array.isArray(q.distractorReasons)
            ? q.distractorReasons.slice(0, 4).map((r) => sanitizeStudyOutputText(r))
            : undefined,
          conceptTag: q.conceptTag ? sanitizeStudyOutputText(q.conceptTag) : undefined,
          difficultyTag: mem.difficulty,
        }))
    : [];

  const qcmQuestions: StudyQcmQuestion[] =
    cleanedQcm.length >= 3 ? cleanedQcm : fallback.qcmQuestions;

  const cleanedOpen = Array.isArray(raw.openQuestions)
    ? raw.openQuestions
        .map((q, i) => ({
          id: `open_ai_${i}_${Date.now()}`,
          question: sanitizeStudyOutputText(q.question),
          expectedConcepts: Array.isArray(q.expectedConcepts)
            ? q.expectedConcepts.map((c) => sanitizeStudyOutputText(c)).filter(Boolean)
            : [],
          hint: q.hint ? sanitizeStudyOutputText(q.hint) : undefined,
          difficultyTag: mem.difficulty,
        }))
        .filter((q) => q.question.length >= 12)
    : [];

  const openQuestions: StudyOpenQuestion[] =
    cleanedOpen.length > 0 ? cleanedOpen : fallback.openQuestions;

  const cleanedFlashcards = Array.isArray(raw.flashcards)
    ? raw.flashcards
        .map((f, i) => ({
          id: `fc_ai_${i}_${Date.now()}`,
          front: sanitizeStudyOutputText(f.front),
          back: sanitizeStudyOutputText(f.back),
          mastered: false,
        }))
        .filter((f) => f.front.length >= 4 && f.back.length >= 8)
    : [];

  const flashcards: StudyFlashcard[] =
    cleanedFlashcards.length > 0 ? cleanedFlashcards : fallback.flashcards;

  const cleanedExamQcm = Array.isArray(raw.examQcm)
    ? raw.examQcm
        .filter((q) => isValidPedagogicalQcmItem(q, kb.docType))
        .map((q, i) => ({
          id: `eq_ai_${i}_${Date.now()}`,
          question: sanitizeStudyOutputText(q.question),
          options: q.options.slice(0, 4).map((o) => sanitizeStudyOutputText(o)),
          correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
          explanation: sanitizeStudyOutputText(q.explanation) || '',
          intuitiveExplanation: q.intuitiveExplanation
            ? sanitizeStudyOutputText(q.intuitiveExplanation)
            : undefined,
          keyFormulaOrMechanism: q.keyFormulaOrMechanism
            ? sanitizeStudyOutputText(q.keyFormulaOrMechanism)
            : undefined,
          distractorReasons: Array.isArray(q.distractorReasons)
            ? q.distractorReasons.slice(0, 4).map((r) => sanitizeStudyOutputText(r))
            : undefined,
          conceptTag: q.conceptTag ? sanitizeStudyOutputText(q.conceptTag) : undefined,
          difficultyTag: mem.difficulty,
        }))
    : [];

  const examQcm: StudyQcmQuestion[] =
    cleanedExamQcm.length >= 3 ? cleanedExamQcm : fallback.examQcm;

  const examShort: StudyExamShortQuestion[] =
    Array.isArray(raw.examShort) && raw.examShort.length > 0
      ? raw.examShort.map((q, i) => ({
          id: `es_ai_${i}_${Date.now()}`,
          question: q.question,
          expectedConcepts: Array.isArray(q.expectedConcepts)
            ? q.expectedConcepts
            : [],
        }))
      : fallback.examShort;

  const feynmanConcepts =
    Array.isArray(raw.feynmanConcepts) && raw.feynmanConcepts.length > 0
      ? raw.feynmanConcepts.map((c, i) => ({
          id: `feyn_ai_${i}_${Date.now()}`,
          title: c.title,
          context: c.context,
        }))
      : fallback.feynmanConcepts;

  const updatedChapters = appendHistoryToChapters(
    fallback.chapters,
    'all',
    [...qcmQuestions.map((q) => q.question), ...openQuestions.map((q) => q.question)]
  );

  return {
    subject: raw.subject?.trim() || kb.subject || fallback.subject,
    activeLang: lang,
    sourceFiles,
    courseText: rawSourceText,
    generatedCourseContent: kb.generatedCourseContent,
    generatedMode: 'ai',
    docType: kb.docType,
    detectedThemes: updatedChapters.map((c) => c.title),
    detectedChapters: updatedChapters.map((c) => c.title),
    chapters: updatedChapters,
    normalizedDocs: kb.normalizedDocs,
    wikiKnowledge: kb.wikiKnowledge,
    summaryBlocks,
    qcmQuestions,
    openQuestions,
    flashcards,
    examQcm,
    examShort,
    feynmanConcepts,
  };
}

/* ========================================================================== */
/* ÉTAPE B — GÉNÉRATION DES 7 SPHÈRES SUR generatedCourseContent              */
/* ========================================================================== */
export async function generateStudyModulesFromCourse(
  kb: PreparedKnowledgeBase,
  sourceFiles: string[],
  rawSourceText: string,
  lang: LangCode,
  section?: 'summary' | 'qcm',
  seedOffset = 0
): Promise<StudyDataset> {
  const memoryContext = buildLearningMemoryPromptContext(
    getScopedLearningMemory(kb.subject, kb.chapters),
    lang
  );

  const targetLanguage = targetLanguageName(lang);
  const systemPrompt = [
    `You are an elite university professor and exam designer specializing in "${kb.subject}".`,
    `MANDATORY LANGUAGE: Write ALL fields strictly in ${targetLanguage} with ZERO residual words from other languages.`,
    'Return valid JSON with exact keys: subject, summaryBlocks, qcmQuestions, openQuestions, flashcards, examQcm, examShort, feynmanConcepts.',
    'QUALITY RULES:',
    '- summaryBlocks: 8-12 structured blocks covering ALL chapters (categories: "definition", "formula", "example", "trap"). Include guiding ideas, exact formulas, step-by-step mechanisms, and exam traps.',
    '- qcmQuestions & examQcm: university-level MCQs with 4 credible, distinct options (no "All of the above", no placeholder letters, NO Markdown table pipe "|"), exactly 1 unambiguous correctIndex (0..3), "explanation", "intuitiveExplanation" (why the right choice makes sense), "keyFormulaOrMechanism" (formula or core rule), "distractorReasons" (array of 4 concise reasons aligned with options 0..3), and "conceptTag".',
    '- openQuestions & examShort: analytical questions with expectedConcepts array and hint.',
    '- flashcards: concise active-recall front/back pairs.',
    '- feynmanConcepts: core mechanisms to explain simply.',
    kb.docType === 'SYLLABUS_OR_SLIDES'
      ? 'STRICT SYLLABUS/SLIDES RULE: NEVER ask meta-questions about the outline, slide numbers, or chapter order. Teach and test the underlying domain concepts directly.'
      : '',
    'NEGATIVE RULE: Never start questions or explanations with "According to the document", "In the slide", or hollow generic filler.',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `Subject: ${kb.subject}`,
    `Themes (${kb.detectedThemes.length}): ${kb.detectedThemes.join(' | ')}`,
    memoryContext ? `Adaptive memory:\n${memoryContext}` : '',
    section ? `Priority section: ${section}` : '',
    `Course:\n${kb.generatedCourseContent.slice(0, 24000)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const aiRes = await runSmartAiJson<Partial<StudyDataset>>(
      userPrompt,
      systemPrompt,
      { lang, source: 'study', maxTokens: 2800, temperature: 0.3 }
    );
    if (aiRes?.data) {
      return hydrateAiDatasetFromCourse(
        aiRes.data,
        kb,
        sourceFiles,
        rawSourceText,
        lang
      );
    }
  } catch {
    // Fall back cleanly to autonomous generation from generatedCourseContent
  }

  return buildLocalModulesFromGeneratedCourse(
    kb,
    sourceFiles,
    rawSourceText,
    lang,
    seedOffset
  );
}

/* ========================================================================== */
/* ÉTAPE C — GÉNÉRATION MASSIVE & RENOUVELABLE CIBLÉE PAR CHAPITRE            */
/* ========================================================================== */
export async function generateStudyModuleBatch(params: {
  studyData: StudyDataset;
  module: 'qcm' | 'open' | 'flashcards' | 'exam' | 'feynman' | 'summary';
  chapterId: string | 'all';
  count: 10 | 20 | 30;
  lang: LangCode;
}): Promise<StudyDataset> {
  const { studyData, module, chapterId, count, lang } = params;

  const allChapters =
    studyData.chapters && studyData.chapters.length > 0
      ? studyData.chapters
      : segmentNormalizedCorpusIntoChapters(
          studyData.courseText,
          studyData.subject,
          studyData.detectedThemes,
          studyData.sourceFiles,
          lang
        );
  const mem = getScopedLearningMemory(studyData.subject, allChapters);
  const memoryContext = buildLearningMemoryPromptContext(mem, lang);

  const targetChapters =
    chapterId === 'all'
      ? allChapters
      : allChapters.filter((c) => c.id === chapterId);

  const effectiveChapters = targetChapters.length > 0 ? targetChapters : allChapters;
  const targetChapterTitle =
    chapterId === 'all'
      ? studyData.subject
      : effectiveChapters[0]?.title || studyData.subject;

  const chapterContent = effectiveChapters
    .map((c) => `## ${c.title}\n${c.fullLesson}\n\n${c.sourceExcerpt}`)
    .join('\n\n')
    .slice(0, 42000);

  const excludeQuestions = effectiveChapters.flatMap((c) => c.questionHistory);
  const excludeSet = new Set(excludeQuestions.map(normalizeToken));

  // 1. Cascade IA 4 niveaux (Cloud BYOK -> Ollama Local -> WebLLM WebGPU)
  try {
    type BatchPayload = {
      qcmQuestions?: StudyQcmQuestion[];
      openQuestions?: StudyOpenQuestion[];
      flashcards?: StudyFlashcard[];
      feynmanConcepts?: StudyDataset['feynmanConcepts'];
      summaryBlocks?: StudySummaryBlock[];
    };

    const targetLanguage = targetLanguageName(lang);
    const expectedKey =
      module === 'qcm' || module === 'exam'
        ? 'qcmQuestions'
        : module === 'open'
          ? 'openQuestions'
          : module === 'flashcards'
            ? 'flashcards'
            : module === 'feynman'
              ? 'feynmanConcepts'
              : 'summaryBlocks';

    const systemPrompt = [
      `You are an expert university professor of "${studyData.subject}".`,
      `MANDATORY LANGUAGE: Write strictly in ${targetLanguage} with ZERO residual words from any other language.`,
      `Generate exactly ${count} brand-new ${module} items under JSON key "${expectedKey}".`,
      module === 'qcm' || module === 'exam'
        ? 'UNIVERSITY MCQ RULES: Each item must have { "question": string, "options": [4 credible options], "correctIndex": 0|1|2|3, "explanation": "Full pedagogical explanation", "intuitiveExplanation": "Why the right answer is logical", "keyFormulaOrMechanism": "Key formula or core mechanism", "distractorReasons": [4 concise reasons explaining why each option is right/wrong], "conceptTag": "short concept name" }. Avoid trivial word-matching, avoid Markdown pipe "|", avoid "All of the above", and test mechanisms, formulas, and exam traps.'
        : module === 'summary'
          ? 'SYNTHESIS RULES: Cover guiding ideas, formulas, mechanisms, and exam traps using categories "definition" | "formula" | "example" | "trap".'
          : 'Ensure high academic precision and zero meta-references like "according to the document".',
      studyData.docType === 'SYLLABUS_OR_SLIDES'
        ? 'STRICT SYLLABUS/SLIDES RULE: NEVER generate meta-questions about the syllabus, plan structure, or slide numbering.'
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const userPrompt = [
      `Subject: ${studyData.subject}`,
      `Target Chapter: ${targetChapterTitle}`,
      memoryContext ? `Adaptive Memory:\n${memoryContext}` : '',
      excludeQuestions.length > 0
        ? `Do NOT repeat these existing prompts:\n${excludeQuestions.slice(-30).join('\n')}`
        : '',
      `Chapter Content:\n${chapterContent.slice(0, 14000)}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const aiBatch = await runSmartAiJson<BatchPayload>(userPrompt, systemPrompt, {
      lang,
      source: 'study',
      maxTokens: 2400,
    });

    if (aiBatch?.data) {
      const b = aiBatch.data;
      const nextData: StudyDataset = { ...studyData };
      const recordedPrompts: string[] = [];

      if (module === 'qcm' && Array.isArray(b.qcmQuestions) && b.qcmQuestions.length > 0) {
        const cleanBatch = b.qcmQuestions.filter((q) =>
          isValidPedagogicalQcmItem(q, studyData.docType)
        );
        if (cleanBatch.length > 0) {
          nextData.qcmQuestions = cleanBatch.map((q, i) => {
            const cleanQ = sanitizeStudyOutputText(q.question);
            recordedPrompts.push(cleanQ);
            return {
              id: `qcm_b_${Date.now()}_${i}`,
              question: cleanQ,
              options: q.options.slice(0, 4).map((o) => sanitizeStudyOutputText(o)),
              correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
              explanation: sanitizeStudyOutputText(q.explanation) || '',
              intuitiveExplanation: q.intuitiveExplanation
                ? sanitizeStudyOutputText(q.intuitiveExplanation)
                : undefined,
              keyFormulaOrMechanism: q.keyFormulaOrMechanism
                ? sanitizeStudyOutputText(q.keyFormulaOrMechanism)
                : undefined,
              distractorReasons: Array.isArray(q.distractorReasons)
                ? q.distractorReasons.slice(0, 4).map((r) => sanitizeStudyOutputText(r))
                : undefined,
              conceptTag: q.conceptTag ? sanitizeStudyOutputText(q.conceptTag) : undefined,
              chapterId: chapterId === 'all' ? undefined : chapterId,
              chapterTitle: targetChapterTitle,
              difficultyTag: mem.difficulty,
            };
          });
        }
      } else if (module === 'exam' && Array.isArray(b.qcmQuestions) && b.qcmQuestions.length > 0) {
        const cleanBatch = b.qcmQuestions.filter((q) =>
          isValidPedagogicalQcmItem(q, studyData.docType)
        );
        if (cleanBatch.length > 0) {
          nextData.examQcm = cleanBatch.map((q, i) => {
            const cleanQ = sanitizeStudyOutputText(q.question);
            recordedPrompts.push(cleanQ);
            return {
              id: `eq_b_${Date.now()}_${i}`,
              question: cleanQ,
              options: q.options.slice(0, 4).map((o) => sanitizeStudyOutputText(o)),
              correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
              explanation: sanitizeStudyOutputText(q.explanation) || '',
              intuitiveExplanation: q.intuitiveExplanation
                ? sanitizeStudyOutputText(q.intuitiveExplanation)
                : undefined,
              keyFormulaOrMechanism: q.keyFormulaOrMechanism
                ? sanitizeStudyOutputText(q.keyFormulaOrMechanism)
                : undefined,
              distractorReasons: Array.isArray(q.distractorReasons)
                ? q.distractorReasons.slice(0, 4).map((r) => sanitizeStudyOutputText(r))
                : undefined,
              conceptTag: q.conceptTag ? sanitizeStudyOutputText(q.conceptTag) : undefined,
              chapterId: chapterId === 'all' ? undefined : chapterId,
              chapterTitle: targetChapterTitle,
              difficultyTag: mem.difficulty,
            };
          });
        }
      } else if (module === 'open' && Array.isArray(b.openQuestions) && b.openQuestions.length > 0) {
        nextData.openQuestions = b.openQuestions.map((q, i) => {
          recordedPrompts.push(q.question);
          return {
            id: `open_b_${Date.now()}_${i}`,
            question: q.question,
            expectedConcepts: Array.isArray(q.expectedConcepts) ? q.expectedConcepts : [],
            hint: q.hint,
            chapterId: chapterId === 'all' ? undefined : chapterId,
            chapterTitle: targetChapterTitle,
            difficultyTag: mem.difficulty,
          };
        });
      } else if (module === 'flashcards' && Array.isArray(b.flashcards) && b.flashcards.length > 0) {
        nextData.flashcards = b.flashcards.map((f, i) => {
          recordedPrompts.push(f.front);
          return {
            id: `fc_b_${Date.now()}_${i}`,
            front: f.front,
            back: f.back,
            mastered: false,
            chapterId: chapterId === 'all' ? undefined : chapterId,
            chapterTitle: targetChapterTitle,
          };
        });
      } else if (
        module === 'feynman' &&
        Array.isArray(b.feynmanConcepts) &&
        b.feynmanConcepts.length > 0
      ) {
        nextData.feynmanConcepts = b.feynmanConcepts.map((c, i) => {
          recordedPrompts.push(c.title);
          return {
            id: `feyn_b_${Date.now()}_${i}`,
            title: c.title,
            context: c.context,
            chapterId: chapterId === 'all' ? undefined : chapterId,
            chapterTitle: targetChapterTitle,
          };
        });
      } else if (
        module === 'summary' &&
        Array.isArray(b.summaryBlocks) &&
        b.summaryBlocks.length > 0
      ) {
        const validCat = new Set<StudyColorCategory>([
          'definition',
          'formula',
          'example',
          'trap',
        ]);
        nextData.summaryBlocks = b.summaryBlocks.map((s, i) => {
          recordedPrompts.push(s.title);
          return {
            id: `sum_b_${Date.now()}_${i}`,
            category: validCat.has(s.category) ? s.category : 'definition',
            title: s.title,
            content: s.content,
            chapterId: chapterId === 'all' ? undefined : chapterId,
            chapterTitle: targetChapterTitle,
          };
        });
      }

      if (recordedPrompts.length > 0) {
        nextData.chapters = appendHistoryToChapters(
          allChapters,
          chapterId,
          recordedPrompts
        );
        return nextData;
      }
    }
  } catch {
    // Fall back cleanly to autonomous deep batch generator (Tier 4)
  }

  // 2. Autonomous local deep batch generation
  const localBatch = generateLocalBatchItems({
    module,
    subject: studyData.subject,
    chapters: effectiveChapters,
    wikiKnowledge: studyData.wikiKnowledge ?? [],
    count,
    excludeSet,
    difficulty: mem.difficulty,
    weakConcepts: mem.weakConcepts,
    lang,
    seedOffset: excludeQuestions.length + Date.now() % 97,
  });

  const nextData: StudyDataset = { ...studyData };
  const recorded: string[] = [];

  if (module === 'qcm' && localBatch.qcmQuestions) {
    nextData.qcmQuestions = localBatch.qcmQuestions;
    recorded.push(...localBatch.qcmQuestions.map((q) => q.question));
  } else if (module === 'exam' && localBatch.qcmQuestions) {
    nextData.examQcm = localBatch.qcmQuestions;
    recorded.push(...localBatch.qcmQuestions.map((q) => q.question));
  } else if (module === 'open' && localBatch.openQuestions) {
    nextData.openQuestions = localBatch.openQuestions;
    recorded.push(...localBatch.openQuestions.map((q) => q.question));
  } else if (module === 'flashcards' && localBatch.flashcards) {
    nextData.flashcards = localBatch.flashcards;
    recorded.push(...localBatch.flashcards.map((f) => f.front));
  } else if (module === 'feynman' && localBatch.feynmanConcepts) {
    nextData.feynmanConcepts = localBatch.feynmanConcepts;
    recorded.push(...localBatch.feynmanConcepts.map((c) => c.title));
  } else if (module === 'summary' && localBatch.summaryBlocks) {
    nextData.summaryBlocks = localBatch.summaryBlocks;
    recorded.push(...localBatch.summaryBlocks.map((s) => s.title));
  }

  nextData.chapters = appendHistoryToChapters(allChapters, chapterId, recorded);
  return nextData;
}

export async function createStudyProject(
  subject: string,
  sourceFiles: string[],
  rawSourceText: string,
  lang: LangCode,
  normalizedDocs?: Array<{ name: string; format: string; charCount: number }>
): Promise<ProjectData> {
  const kb = await prepareStudyKnowledgeBase(
    subject,
    sourceFiles,
    rawSourceText,
    lang,
    undefined,
    normalizedDocs
  );

  const studyData = await generateStudyModulesFromCourse(
    kb,
    sourceFiles,
    rawSourceText,
    lang
  );

  return {
    title: kb.subject,
    domain:
      lang === 'en'
        ? 'Student Revision Space'
        : lang === 'zh'
          ? '学生复习空间'
          : 'Espace Révision Étudiant',
    analysisMode: studyData.generatedMode === 'ai' ? 'ai' : 'heuristic',
    isComptaMode: false,
    isStudyMode: true,
    studyData,
    poles: buildStudyPoles(lang),
    importedPlanText: rawSourceText,
  };
}

export async function rebuildStudyDatasetWithMode(
  current: StudyDataset,
  targetDocType: StudyDocType,
  lang: LangCode
): Promise<StudyDataset> {
  const kb = await prepareStudyKnowledgeBase(
    current.subject,
    current.sourceFiles,
    current.courseText,
    lang,
    targetDocType,
    current.normalizedDocs
  );
  return generateStudyModulesFromCourse(
    kb,
    current.sourceFiles,
    current.courseText,
    lang
  );
}

export async function regenerateStudySection(
  current: StudyDataset,
  lang: LangCode,
  section: 'summary' | 'qcm',
  iteration: number
): Promise<StudyDataset> {
  const targetCount = section === 'qcm' ? 10 : 12;
  return generateStudyModuleBatch({
    studyData: current,
    module: section,
    chapterId: 'all',
    count: targetCount === 12 ? 10 : 10,
    lang,
  });
}

export async function gradeOpenAnswer(
  question: StudyOpenQuestion,
  studentAnswer: string,
  studyData: StudyDataset,
  lang: LangCode
): Promise<StudyOpenGrade> {
  try {
    const targetLanguage = targetLanguageName(lang);
    const aiGrade = await runSmartAiJson<StudyOpenGrade>(
      `Subject: ${studyData.subject}\nQuestion: ${question.question}\nExpected concepts: ${question.expectedConcepts.join(', ')}\nReference excerpt:\n${(
        studyData.generatedCourseContent || studyData.courseText
      ).slice(0, 6000)}\nStudent Answer:\n${studentAnswer}`,
      `Grade the student's answer out of 20 strictly in ${targetLanguage}. Return JSON: { "scoreOutOf20": number, "strengths": string[], "gaps": string[], "idealAnswer": string }.`,
      { lang, source: 'study', maxTokens: 900 }
    );
    if (aiGrade?.data && typeof aiGrade.data.scoreOutOf20 === 'number') {
      return aiGrade.data;
    }
  } catch {
    // Fall back cleanly to local rubric grader (Tier 4)
  }

  const normAns = normalizeToken(studentAnswer);
  const words = studentAnswer.trim().split(/\s+/).filter(Boolean).length;
  const matched = question.expectedConcepts.filter((c) =>
    normAns.includes(normalizeToken(c))
  );
  const missing = question.expectedConcepts.filter(
    (c) => !normAns.includes(normalizeToken(c))
  );

  const ratio =
    question.expectedConcepts.length > 0
      ? matched.length / question.expectedConcepts.length
      : Math.min(1, words / 40);
  const lengthBonus = Math.min(5, Math.floor(words / 10));
  const rawScore = Math.min(20, Math.max(3, Math.round(ratio * 15 + lengthBonus)));

  if (lang === 'en') {
    return {
      scoreOutOf20: rawScore,
      strengths:
        matched.length > 0
          ? matched.map((m) => `Key notion integrated: "${m}"`)
          : words >= 20
            ? ['Clear effort to structure an argued response']
            : ['Direct attempt at addressing the prompt'],
      gaps:
        missing.length > 0
          ? missing.map((m) => `Missing or under-explained concept: "${m}"`)
          : ['Add a concrete example to strengthen exam precision'],
      idealAnswer:
        question.hint ||
        `A complete answer on ${studyData.subject} defines ${question.expectedConcepts.join(', ')}, links cause and effect explicitly, and finishes with an illustrative example or boundary case.`,
    };
  }
  if (lang === 'zh') {
    return {
      scoreOutOf20: rawScore,
      strengths:
        matched.length > 0
          ? matched.map((m) => `已准确涵盖核心概念：“${m}”`)
          : words >= 15
            ? ['论述具备一定条理与作答完整度']
            : ['已切入题目核心方向'],
      gaps:
        missing.length > 0
          ? missing.map((m) => `遗漏或展开不足的要点：“${m}”`)
          : ['建议补充一个具体案例或限制条件以拿到更高分'],
      idealAnswer:
        question.hint ||
        `关于《${studyData.subject}》的规范答案应明确界定 ${question.expectedConcepts.join('、')}，梳理其中的因果逻辑链，并结合一个典型案例说明适用边界。`,
    };
  }
  return {
    scoreOutOf20: rawScore,
    strengths:
      matched.length > 0
        ? matched.map((m) => `Notion clé bien mobilisée : « ${m} »`)
        : words >= 20
          ? ['Effort visible de structuration et d’argumentation']
          : ['Réponse engagée sur la problématique posée'],
    gaps:
      missing.length > 0
        ? missing.map((m) => `Notion oubliée ou à préciser : « ${m} »`)
        : ['Ajoutez un exemple précis pour consolider la copie d’examen'],
    idealAnswer:
      question.hint ||
      `Une copie solide sur « ${studyData.subject} » définit rigoureusement ${question.expectedConcepts.join(', ')}, explicite les mécanismes de cause à effet et illustre le propos par un cas concret ou une exception.`,
  };
}

export async function evaluateFeynman(
  conceptTitle: string,
  conceptContext: string,
  explanation: string,
  studyData: StudyDataset,
  lang: LangCode
): Promise<StudyFeynmanResult> {
  try {
    const targetLanguage = targetLanguageName(lang);
    const aiFeynman = await runSmartAiJson<StudyFeynmanResult>(
      `Subject: ${studyData.subject}\nConcept: ${conceptTitle} (${conceptContext})\nCourse Reference:\n${(
        studyData.generatedCourseContent || studyData.courseText
      ).slice(0, 5000)}\nStudent Explanation:\n${explanation}`,
      `Evaluate this Feynman explanation in ${targetLanguage}. Detect unexplained jargon and missing causal links. Return JSON: { "clarityScore": number, "jargonDetected": string[], "missingLinks": string[], "feedback": string, "limpidVersion": string }.`,
      { lang, source: 'study', maxTokens: 900 }
    );
    if (aiFeynman?.data && typeof aiFeynman.data.clarityScore === 'number') {
      return aiFeynman.data;
    }
  } catch {
    // Fall back cleanly to local Feynman heuristic (Tier 4)
  }

  const words = explanation.trim().split(/\s+/).filter(Boolean);
  const jargonCandidates = words
    .map((w) => w.replace(/[^\p{L}-]/gu, ''))
    .filter((w) => w.length >= 11 && w.toLowerCase() !== conceptTitle.toLowerCase())
    .slice(0, 4);

  const hasAnalogy = /comme|imagin|exemple|analog|c'est-à-dire|like|imagine|for example|就像|比喻|例如/i.test(
    explanation
  );
  const baseClarity = Math.min(
    94,
    Math.max(
      28,
      45 +
        Math.min(30, words.length) -
        jargonCandidates.length * 8 +
        (hasAnalogy ? 14 : 0)
    )
  );

  if (lang === 'en') {
    return {
      clarityScore: baseClarity,
      jargonDetected: jargonCandidates,
      missingLinks: [
        ...(hasAnalogy ? [] : ['Add a concrete everyday analogy so a beginner can picture it immediately']),
        ...(words.length < 25 ? ['Explain WHY this mechanism happens, not just what it is called'] : []),
      ],
      feedback:
        baseClarity >= 75
          ? 'Clear and accessible explanation! Tightening causal transitions will make it rock-solid.'
          : 'Good intuition, but simplify long technical terms and walk step-by-step from cause to result.',
      limpidVersion: `Think of "${conceptTitle}" in ${studyData.subject} as a simple cause-and-effect chain: first establish the starting condition (${conceptContext.slice(0, 120)}), then trace how one step triggers the next without hidden assumptions.`,
    };
  }
  if (lang === 'zh') {
    return {
      clarityScore: baseClarity,
      jargonDetected: jargonCandidates,
      missingLinks: [
        ...(hasAnalogy ? [] : ['建议加入一个日常生活类比，让零基础的人一听就懂']),
        ...(words.length < 18 ? ['请进一步解释“为什么会这样”，而不仅是复述概念名称'] : []),
      ],
      feedback:
        baseClarity >= 75
          ? '讲解非常清晰直观！如果再补全因果过渡句会更完美。'
          : '直觉方向正确，但建议拆解晦涩术语，用一步步的因果关系讲透彻。',
      limpidVersion: `可以把《${studyData.subject}》中的“${conceptTitle}”想象成一个简单的链条：先明确起点条件（${conceptContext.slice(0, 90)}），再观察第一步如何自然推导出下一步结果，不用背诵生僻术语也能理解。`,
    };
  }
  return {
    clarityScore: baseClarity,
    jargonDetected: jargonCandidates,
    missingLinks: [
      ...(hasAnalogy
        ? []
        : ['Ajoutez une analogie du quotidien pour qu’un débutant visualise immédiatement l’idée']),
      ...(words.length < 25
        ? ['Expliquez POURQUOI ce mécanisme se produit et pas seulement son nom']
        : []),
    ],
    feedback:
      baseClarity >= 75
        ? 'Explication claire et accessible ! Quelques transitions causales la rendront imbattable.'
        : 'Bonne intuition, mais simplifiez les termes techniques et détaillez chaque étape cause → effet.',
    limpidVersion: `Imaginez « ${conceptTitle} » dans « ${studyData.subject} » comme une chaîne simple de cause à effet : posez d’abord le point de départ (${conceptContext.slice(0, 120)}), puis montrez comment chaque étape entraîne la suivante avec des mots de tous les jours.`,
  };
}

/* ========================================================================== */
/* ÉTAPE D — TRADUCTION RÉACTIVE DU CORPUS D'ÉTUDE (FR / EN / ZH)            */
/* ========================================================================== */
interface TranslatedStudyPayload {
  subject?: string;
  chapters?: Array<{ id: string; title: string; fullLesson: string; concepts?: string[] }>;
  summaryBlocks?: StudySummaryBlock[];
  qcmQuestions?: StudyQcmQuestion[];
  openQuestions?: StudyOpenQuestion[];
  flashcards?: StudyFlashcard[];
  examQcm?: StudyQcmQuestion[];
  examShort?: StudyExamShortQuestion[];
  feynmanConcepts?: StudyDataset['feynmanConcepts'];
  savedOpenGrades?: Record<string, StudyOpenGrade>;
  savedFeynmanResults?: Record<string, StudyFeynmanResult>;
}

function mergeTranslatedStudyPayload(
  source: StudyDataset,
  translated: TranslatedStudyPayload,
  targetLang: LangCode
): StudyDataset {
  const nextSubject = translated.subject?.trim() || source.subject;

  const chMap = new Map(
    (translated.chapters || []).map((c) => [c.id, c])
  );
  const nextChapters: StudyChapter[] = source.chapters.map((ch, idx) => {
    const tr = chMap.get(ch.id) || translated.chapters?.[idx];
    if (!tr) return ch;
    return {
      ...ch,
      title: tr.title || ch.title,
      fullLesson: tr.fullLesson || ch.fullLesson,
      concepts: Array.isArray(tr.concepts) && tr.concepts.length > 0 ? tr.concepts : ch.concepts,
    };
  });

  const nextCourseContent = [
    `# ${nextSubject}`,
    '',
    ...nextChapters.flatMap((c) => [`## ${c.title}`, c.fullLesson.trim(), '']),
  ]
    .join('\n')
    .trim();

  const sumMap = new Map((translated.summaryBlocks || []).map((b) => [b.id, b]));
  const nextSummary = source.summaryBlocks.map((b, i) => {
    const tr = sumMap.get(b.id) || translated.summaryBlocks?.[i];
    return tr
      ? {
          ...b,
          title: tr.title || b.title,
          content: tr.content || b.content,
          chapterTitle: tr.chapterTitle || b.chapterTitle,
        }
      : b;
  });

  const qcmMap = new Map((translated.qcmQuestions || []).map((q) => [q.id, q]));
  const nextQcm = source.qcmQuestions.map((q, i) => {
    const tr = qcmMap.get(q.id) || translated.qcmQuestions?.[i];
    return tr
      ? {
          ...q,
          question: tr.question || q.question,
          options:
            Array.isArray(tr.options) && tr.options.length >= 2
              ? tr.options.slice(0, 4)
              : q.options,
          explanation: tr.explanation || q.explanation,
          chapterTitle: tr.chapterTitle || q.chapterTitle,
        }
      : q;
  });

  const openMap = new Map((translated.openQuestions || []).map((q) => [q.id, q]));
  const nextOpen = source.openQuestions.map((q, i) => {
    const tr = openMap.get(q.id) || translated.openQuestions?.[i];
    return tr
      ? {
          ...q,
          question: tr.question || q.question,
          expectedConcepts:
            Array.isArray(tr.expectedConcepts) && tr.expectedConcepts.length > 0
              ? tr.expectedConcepts
              : q.expectedConcepts,
          hint: tr.hint ?? q.hint,
          chapterTitle: tr.chapterTitle || q.chapterTitle,
        }
      : q;
  });

  const fcMap = new Map((translated.flashcards || []).map((f) => [f.id, f]));
  const nextFlashcards = source.flashcards.map((f, i) => {
    const tr = fcMap.get(f.id) || translated.flashcards?.[i];
    return tr
      ? {
          ...f,
          front: tr.front || f.front,
          back: tr.back || f.back,
          chapterTitle: tr.chapterTitle || f.chapterTitle,
        }
      : f;
  });

  const eqMap = new Map((translated.examQcm || []).map((q) => [q.id, q]));
  const nextExamQcm = source.examQcm.map((q, i) => {
    const tr = eqMap.get(q.id) || translated.examQcm?.[i];
    return tr
      ? {
          ...q,
          question: tr.question || q.question,
          options:
            Array.isArray(tr.options) && tr.options.length >= 2
              ? tr.options.slice(0, 4)
              : q.options,
          explanation: tr.explanation || q.explanation,
          chapterTitle: tr.chapterTitle || q.chapterTitle,
        }
      : q;
  });

  const esMap = new Map((translated.examShort || []).map((q) => [q.id, q]));
  const nextExamShort = source.examShort.map((q, i) => {
    const tr = esMap.get(q.id) || translated.examShort?.[i];
    return tr
      ? {
          ...q,
          question: tr.question || q.question,
          expectedConcepts:
            Array.isArray(tr.expectedConcepts) && tr.expectedConcepts.length > 0
              ? tr.expectedConcepts
              : q.expectedConcepts,
          chapterTitle: tr.chapterTitle || q.chapterTitle,
        }
      : q;
  });

  const feynMap = new Map((translated.feynmanConcepts || []).map((c) => [c.id, c]));
  const nextFeynman = source.feynmanConcepts.map((c, i) => {
    const tr = feynMap.get(c.id) || translated.feynmanConcepts?.[i];
    return tr
      ? {
          ...c,
          title: tr.title || c.title,
          context: tr.context || c.context,
          chapterTitle: tr.chapterTitle || c.chapterTitle,
        }
      : c;
  });

  return {
    ...source,
    subject: nextSubject,
    activeLang: targetLang,
    detectedThemes: nextChapters.map((c) => c.title),
    detectedChapters: nextChapters.map((c) => c.title),
    chapters: nextChapters,
    generatedCourseContent: nextCourseContent || source.generatedCourseContent,
    wikiKnowledge: [],
    summaryBlocks: nextSummary,
    qcmQuestions: nextQcm,
    openQuestions: nextOpen,
    flashcards: nextFlashcards,
    examQcm: nextExamQcm,
    examShort: nextExamShort,
    feynmanConcepts: nextFeynman,
    savedOpenGrades: translated.savedOpenGrades || source.savedOpenGrades,
    savedFeynmanResults: translated.savedFeynmanResults || source.savedFeynmanResults,
  };
}

function localizeStructuralLabel(raw: string, targetLang: LangCode): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  if (/^(révision de cours|study session|课程复习)$/i.test(trimmed)) {
    return targetLang === 'en'
      ? 'Study Session'
      : targetLang === 'zh'
        ? '课程复习'
        : 'Révision de Cours';
  }
  if (/^(cours|course|课程)$/i.test(trimmed)) {
    return targetLang === 'en' ? 'Course' : targetLang === 'zh' ? '课程' : 'Cours';
  }
  if (/^(introduction|引言)$/i.test(trimmed)) {
    return targetLang === 'zh' ? '引言' : 'Introduction';
  }
  const chapMatch = trimmed.match(/^(?:chapitre|chapter)\s+(\d+)|^第\s*(\d+)\s*章$/i);
  if (chapMatch) {
    const num = chapMatch[1] || chapMatch[2];
    return targetLang === 'en'
      ? `Chapter ${num}`
      : targetLang === 'zh'
        ? `第 ${num} 章`
        : `Chapitre ${num}`;
  }
  const partMatch = trimmed.match(/^(?:partie|part)\s+(\d+)|^第\s*(\d+)\s*部分$/i);
  if (partMatch) {
    const num = partMatch[1] || partMatch[2];
    return targetLang === 'en'
      ? `Part ${num}`
      : targetLang === 'zh'
        ? `第 ${num} 部分`
        : `Partie ${num}`;
  }
  const slideMatch = trimmed.match(/^(?:diapositive|slide)\s+(\d+)|^幻灯片\s*(\d+)$/i);
  if (slideMatch) {
    const num = slideMatch[1] || slideMatch[2];
    return targetLang === 'en'
      ? `Slide ${num}`
      : targetLang === 'zh'
        ? `幻灯片 ${num}`
        : `Diapositive ${num}`;
  }
  return trimmed;
}

export async function translateStudyContent(
  studyData: StudyDataset,
  targetLang: LangCode
): Promise<StudyDataset> {
  if (studyData.activeLang === targetLang) {
    return studyData;
  }

  const payload = {
    subject: studyData.subject,
    chapters: studyData.chapters.map((c) => ({
      id: c.id,
      title: c.title,
      fullLesson: c.fullLesson,
      concepts: c.concepts,
    })),
    summaryBlocks: studyData.summaryBlocks,
    qcmQuestions: studyData.qcmQuestions,
    openQuestions: studyData.openQuestions,
    flashcards: studyData.flashcards,
    examQcm: studyData.examQcm,
    examShort: studyData.examShort,
    feynmanConcepts: studyData.feynmanConcepts,
    savedOpenGrades: studyData.savedOpenGrades || {},
    savedFeynmanResults: studyData.savedFeynmanResults || {},
  };

  // 1. Cascade IA 4 niveaux (Cloud BYOK -> Ollama Local -> WebLLM WebGPU)
  const canTranslateWithAi =
    hasUserCloudKey() ||
    getOllamaDetectionState().detected ||
    getLmStudioDetectionState().detected ||
    isOllamaActive() ||
    isWebLlmReady();

  if (canTranslateWithAi) {
    try {
      const targetLanguage = targetLanguageName(targetLang);
      const [coreTr, evalTr] = await Promise.all([
        runSmartAiJson<TranslatedStudyPayload>(
          JSON.stringify({
            subject: payload.subject,
            chapters: payload.chapters,
            summaryBlocks: payload.summaryBlocks,
          }),
          `Translate ALL natural-language text fields completely into ${targetLanguage} with ZERO residual words from the source language. Keep exact IDs, category keys, and Markdown formatting. Return JSON only.`,
          { lang: targetLang, source: 'study', maxTokens: 2400 }
        ),
        runSmartAiJson<TranslatedStudyPayload>(
          JSON.stringify({
            qcmQuestions: payload.qcmQuestions,
            openQuestions: payload.openQuestions,
            flashcards: payload.flashcards,
            examQcm: payload.examQcm,
            examShort: payload.examShort,
            feynmanConcepts: payload.feynmanConcepts,
            savedOpenGrades: payload.savedOpenGrades,
            savedFeynmanResults: payload.savedFeynmanResults,
          }),
          `Translate ALL quiz/flashcard/feedback text fields completely into ${targetLanguage} with ZERO residual words from the source language. Keep exact IDs, correctIndex values, and numeric scores. Return JSON only.`,
          { lang: targetLang, source: 'study', maxTokens: 2400 }
        ),
      ]);

      if (coreTr?.data || evalTr?.data) {
        const merged = mergeTranslatedStudyPayload(
          studyData,
          { ...(coreTr?.data || {}), ...(evalTr?.data || {}) },
          targetLang
        );
        return {
          ...merged,
          subject: localizeAcademicText(
            localizeStructuralLabel(merged.subject, targetLang),
            targetLang
          ),
          chapters: merged.chapters.map((ch) => ({
            ...ch,
            title: localizeAcademicText(
              localizeStructuralLabel(ch.title, targetLang),
              targetLang
            ),
          })),
        };
      }
    } catch {
      // Fall back seamlessly to autonomous multi-language Wikipedia + localized rebuild
    }
  }

  // 2. Autonomous fallback without API key: domain-filtered Wikipedia in targetLang + full academic translation + localized rebuild
  const localizedSubject = localizeAcademicText(
    localizeStructuralLabel(studyData.subject, targetLang),
    targetLang
  );
  const sourceChapters =
    studyData.chapters && studyData.chapters.length > 0
      ? studyData.chapters
      : segmentNormalizedCorpusIntoChapters(
          studyData.courseText,
          localizedSubject,
          studyData.detectedThemes,
          studyData.sourceFiles,
          targetLang
        );

  const wikiKnowledge = await fetchWikipediaKnowledge(
    sourceChapters.map((c) => c.title),
    localizedSubject,
    targetLang,
    sourceChapters
  );

  const findWiki = (title: string): StudyWikiKnowledgeItem | undefined => {
    const norm = normalizeToken(cleanThemeHeading(title));
    if (!norm || norm.length < 4) return undefined;
    const first = norm.split(/\s+/)[0] || norm;
    return wikiKnowledge.find(
      (w) =>
        normalizeToken(w.topic) === norm ||
        normalizeToken(w.title).includes(norm) ||
        (first.length >= 4 && normalizeToken(w.title).includes(first))
    );
  };

  const localizedChapters: StudyChapter[] = sourceChapters.map((ch) => {
    const rawCleanTitle = localizeStructuralLabel(cleanThemeHeading(ch.title) || ch.title, targetLang);
    const cleanTitle = isConceptualTitle(rawCleanTitle)
      ? localizeAcademicText(rawCleanTitle, targetLang)
      : deduceTitleFromExcerpt(ch.sourceExcerpt, ch.title, targetLang);
    const wiki = findWiki(cleanTitle) || findWiki(ch.title);
    const localizedConcepts = ch.concepts
      .map((c) => sanitizeMemoryConcept(localizeAcademicText(c, targetLang)))
      .filter((c): c is string => Boolean(c && isConceptualTitle(c)));
    const nextChapter: StudyChapter = {
      ...ch,
      title: cleanTitle,
      concepts: localizedConcepts,
    };
    return {
      ...nextChapter,
      fullLesson: buildDenseChapterLessonMarkdown(
        nextChapter,
        localizedSubject,
        wiki,
        targetLang
      ),
    };
  });

  const generatedCourseContent = [
    `# ${localizedSubject}`,
    '',
    ...localizedChapters.flatMap((c) => [`## ${c.title}`, c.fullLesson, '']),
  ]
    .join('\n')
    .trim();

  const rebuilt = buildLocalModulesFromGeneratedCourse(
    {
      subject: localizedSubject,
      docType: studyData.docType,
      detectedThemes: localizedChapters.map((c) => c.title),
      chapters: localizedChapters,
      generatedCourseContent,
      generatedMode: 'local',
      wikiKnowledge,
      normalizedDocs: studyData.normalizedDocs,
    },
    studyData.sourceFiles,
    studyData.courseText,
    targetLang
  );

  return {
    ...rebuilt,
    activeLang: targetLang,
    savedOpenGrades: {},
    savedFeynmanResults: {},
  };
}

export type CoursePedagogicalFormat = 'fiche' | 'cornell' | 'hierarchy';

export type PedagogicalSemanticTone = 'blue' | 'green' | 'amber';

export interface PedagogicalConceptCard {
  id: string;
  title: string;
  content: string;
  category: StudyColorCategory;
  semanticTone: PedagogicalSemanticTone;
  chapterId: string;
  chapterTitle: string;
  tenSecondTakeaway: string;
  analogy: string;
  cornellCue: string;
  cueKeywords: string[];
  causalChain: {
    cause: string;
    mechanism: string;
    consequence: string;
  };
}

export interface PedagogicalChapterSection {
  chapterId: string;
  chapterTitle: string;
  chapterSummary: string;
  cards: PedagogicalConceptCard[];
  comparisonRows: Array<{
    concept: string;
    tone: PedagogicalSemanticTone;
    mechanism: string;
    analogy: string;
    trapHint: string;
  }>;
}

function deriveTenSecondTakeaway(content: string, title: string, lang: LangCode): string {
  const clean = content.replace(/\s+/g, ' ').trim();
  const sentences = clean.split(/(?<=[.!?])\s+/).filter((s) => s.length > 10);
  const first = sentences[0] || clean;
  if (first.length <= 145) return first;
  const trimmed = first.slice(0, 140).replace(/\s+\S*$/, '');
  return trimmed ? `${trimmed}…` : title;
  void lang;
}

function deriveConcreteAnalogy(
  title: string,
  content: string,
  category: StudyColorCategory,
  lang: LangCode
): string {
  const shortTitle = title.split('·')[0]?.trim() || title;
  const lower = content.toLowerCase();

  if (/taux|rate|swap|option|call|put|prime|marge|margin|risque|risk|bilan|trésorerie|cash|ebe/i.test(lower)) {
    if (lang === 'en') {
      return `Think of "${shortTitle}" like an insurance contract: you fix an uncertainty boundary today to protect your outcome tomorrow.`;
    }
    if (lang === 'zh') {
      return `可以把「${shortTitle}」想象成一份保险：用确定的小成本提前锁定未来的波动边界。`;
    }
    return `Imaginez « ${shortTitle} » comme une assurance : on pose un garde-fou dès aujourd'hui pour sécuriser le résultat de demain.`;
  }

  if (category === 'formula' || /=|[+\-*/]|ratio|taux|calcul/i.test(lower)) {
    if (lang === 'en') {
      return `Picture "${shortTitle}" as a balance scale: every variable on one side directly shifts equilibrium on the other.`;
    }
    if (lang === 'zh') {
      return `将「${shortTitle}」看作一架天平：任一参数的变动都会按比例传导至最终平衡结果。`;
    }
    return `Voyez « ${shortTitle} » comme une balance mécanique : chaque paramètre d'entrée déplace proportionnellement l'équilibre final.`;
  }

  if (category === 'trap') {
    if (lang === 'en') {
      return `Exam analogy: like a one-way street sign — reversing the direction (buyer vs seller, cause vs effect) flips the entire answer.`;
    }
    if (lang === 'zh') {
      return `考场类比：就像单行道标识，一旦把方向（买方/卖方、因果顺序）搞反，结论就会完全相反。`;
    }
    return `Réflexe d'examen : comme un panneau à sens unique, inverser le sens (acheteur/vendeur ou cause/effet) renverse toute la réponse.`;
  }

  if (lang === 'en') {
    return `Concrete image: "${shortTitle}" acts as a building block — once its role is clear, the rest of the mechanism clicks into place.`;
  }
  if (lang === 'zh') {
    return `形象理解：「${shortTitle}」就像拼图中的核心支点，先抓住它的作用，整套机制就会一目了然。`;
  }
  return `Image concrète : « ${shortTitle} » joue le rôle de pièce maîtresse — dès que sa fonction est claire, tout le mécanisme s'imbrique naturellement.`;
}

function deriveCausalChain(
  title: string,
  content: string,
  category: StudyColorCategory,
  lang: LangCode
): { cause: string; mechanism: string; consequence: string } {
  const shortTitle = title.split('·')[0]?.trim() || title;
  const clean = content.replace(/\s+/g, ' ').trim();
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);

  // Try extracting explicit causal split if present
  const causalSplit = clean.match(
    /^(.{12,100}?)\s+(?:donc|entraîne|conduit à|permet de|implique|provoque|therefore|leads to|results in|causes|因而|导致|从而)\s+(.{10,130})/i
  );
  if (causalSplit) {
    return {
      cause: causalSplit[1].trim(),
      mechanism: shortTitle,
      consequence: causalSplit[2].replace(/[.]+$/, '').trim(),
    };
  }

  const first = (sentences[0] || clean).slice(0, 115);
  const second = (sentences[1] || '').slice(0, 115);

  if (category === 'trap') {
    return lang === 'en'
      ? {
          cause: `Confusion around ${shortTitle}`,
          mechanism: first,
          consequence: 'Risk of sign or polarity inversion on exam day',
        }
      : lang === 'zh'
        ? {
            cause: `混淆「${shortTitle}」边界条件`,
            mechanism: first,
            consequence: '导致符号、方向或适用前提判断失误',
          }
        : {
            cause: `Confusion fréquente sur ${shortTitle}`,
            mechanism: first,
            consequence: 'Risque d’inversion de signe ou de conclusion en examen',
          };
  }

  return lang === 'en'
    ? {
        cause: `Trigger / Context of ${shortTitle}`,
        mechanism: first,
        consequence: second || `Stabilizes ${shortTitle} decision & analysis`,
      }
    : lang === 'zh'
      ? {
          cause: `${shortTitle} 的触发前提`,
          mechanism: first,
          consequence: second || `形成关于 ${shortTitle} 的明确判断或量化结果`,
        }
      : {
          cause: `Contexte / Déclencheur (${shortTitle})`,
          mechanism: first,
          consequence: second || `Permet d'appliquer et de vérifier ${shortTitle} sans erreur`,
        };
}

function mapCategoryToSemanticTone(category: StudyColorCategory): PedagogicalSemanticTone {
  if (category === 'definition') return 'blue';
  if (category === 'trap') return 'amber';
  return 'green';
}

export function buildPedagogicalCourseStructure(
  studyData: StudyDataset,
  lang: LangCode,
  filter: 'all' | StudyColorCategory = 'all',
  chapterFilter: 'all' | string = 'all'
): PedagogicalChapterSection[] {
  const filteredBlocks = studyData.summaryBlocks.filter((b) => {
    if (filter !== 'all' && b.category !== filter) return false;
    if (chapterFilter !== 'all' && b.chapterId && b.chapterId !== chapterFilter) return false;
    return true;
  });

  const chaptersOrder =
    studyData.chapters.length > 0
      ? studyData.chapters
      : [
          {
            id: 'ch_main',
            title: studyData.subject,
            sourceDoc: studyData.sourceFiles[0] || '',
            sourceExcerpt: '',
            fullLesson: '',
            questionHistory: [],
            concepts: [],
          },
        ];

  const grouped = new Map<string, { title: string; cards: PedagogicalConceptCard[] }>();

  for (const ch of chaptersOrder) {
    if (chapterFilter !== 'all' && ch.id !== chapterFilter) continue;
    grouped.set(ch.id, { title: ch.title, cards: [] });
  }

  for (const block of filteredBlocks) {
    const chId = block.chapterId || chaptersOrder[0]?.id || 'ch_main';
    const chTitle =
      block.chapterTitle ||
      grouped.get(chId)?.title ||
      studyData.subject;
    if (!grouped.has(chId)) {
      grouped.set(chId, { title: chTitle, cards: [] });
    }

    const shortConcept = block.title.split('·')[0]?.trim() || block.title;
    const tone = mapCategoryToSemanticTone(block.category);
    const takeaway =
      block.tenSecondTakeaway || deriveTenSecondTakeaway(block.content, block.title, lang);
    const analogy =
      block.analogy || deriveConcreteAnalogy(block.title, block.content, block.category, lang);
    const causalChain =
      block.causalChain || deriveCausalChain(block.title, block.content, block.category, lang);

    const cue =
      block.cornellCue ||
      (block.category === 'trap'
        ? lang === 'en'
          ? `What trap must be avoided for "${shortConcept}"?`
          : lang === 'zh'
            ? `「${shortConcept}」最容易踩的陷阱是什么？`
            : `Quel piège éviter sur « ${shortConcept} » ?`
        : block.category === 'formula'
          ? lang === 'en'
            ? `How does "${shortConcept}" work / calculate?`
            : lang === 'zh'
              ? `「${shortConcept}」的核心公式或机制是什么？`
              : `Comment fonctionne / se calcule « ${shortConcept} » ?`
          : lang === 'en'
            ? `What defines "${shortConcept}"?`
            : lang === 'zh'
              ? `什么是「${shortConcept}」？`
              : `Comment définir « ${shortConcept} » ?`);

    const cueKeywords = shortConcept
      .split(/[\s,/·–-]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 3)
      .slice(0, 3);

    grouped.get(chId)!.cards.push({
      id: block.id,
      title: block.title,
      content: block.content,
      category: block.category,
      semanticTone: tone,
      chapterId: chId,
      chapterTitle: chTitle,
      tenSecondTakeaway: takeaway,
      analogy,
      cornellCue: cue,
      cueKeywords,
      causalChain,
    });
  }

  const sections: PedagogicalChapterSection[] = [];
  for (const [chapterId, bucket] of grouped.entries()) {
    if (bucket.cards.length === 0) continue;

    const firstDef = bucket.cards.find((c) => c.semanticTone === 'blue') || bucket.cards[0];
    const firstMech = bucket.cards.find((c) => c.semanticTone === 'green');
    const firstTrap = bucket.cards.find((c) => c.semanticTone === 'amber');

    const summaryParts = [firstDef?.tenSecondTakeaway, firstMech?.tenSecondTakeaway]
      .filter(Boolean)
      .join(' ');
    const chapterSummary = firstTrap
      ? `${summaryParts} (${lang === 'en' ? 'Watch out' : lang === 'zh' ? '注意' : 'Vigilance'} : ${firstTrap.tenSecondTakeaway})`
      : summaryParts;

    const comparisonRows = bucket.cards.slice(0, 6).map((card) => ({
      concept: card.title.split('·')[0]?.trim() || card.title,
      tone: card.semanticTone,
      mechanism: card.tenSecondTakeaway,
      analogy: card.analogy,
      trapHint:
        card.semanticTone === 'amber'
          ? card.causalChain.consequence
          : firstTrap?.tenSecondTakeaway || card.causalChain.consequence,
    }));

    sections.push({
      chapterId,
      chapterTitle: bucket.title,
      chapterSummary,
      cards: bucket.cards,
      comparisonRows,
    });
  }

  return sections;
}

export async function generateMozartQcmExamFromRawCourse(params: {
  rawCourse: string;
  subject: string;
  count: 10 | 20 | 30;
  lang: LangCode;
  existingStudyData: StudyDataset;
}): Promise<{
  studyData: StudyDataset;
  usedAi: boolean;
  questionCount: number;
}> {
  const { rawCourse, subject, count, lang, existingStudyData } = params;
  const trimmedCourse = rawCourse.trim();
  const cleanSubject = subject.trim() || existingStudyData.subject || 'Cours';

  const parsedChapters = trimmedCourse
    ? segmentNormalizedCorpusIntoChapters(
        trimmedCourse,
        cleanSubject,
        [],
        existingStudyData.sourceFiles || ['Mozart_Course_Import.txt'],
        lang
      )
    : existingStudyData.chapters || [];

  const targetLanguage = targetLanguageName(lang);
  const systemPrompt = [
    `You are Mozart, an elite academic exam designer specializing in "${cleanSubject}".`,
    `MANDATORY LANGUAGE: Write ALL fields strictly in ${targetLanguage} with ZERO residual words from any other language.`,
    `Generate exactly ${count} high-precision MCQs under JSON key "qcmQuestions".`,
    'Each item MUST follow: { "question": string, "options": [4 credible distinct options], "correctIndex": 0|1|2|3, "explanation": string, "intuitiveExplanation": "Why the right answer makes logical sense", "keyFormulaOrMechanism": "Formula or core rule", "distractorReasons": ["Reason for A", "Reason for B", "Reason for C", "Reason for D"], "conceptTag": "Short concept", "chapterTitle": "Chapter or topic name" }.',
    'Include quantitative/calculation questions if formulas or numbers appear in the source text.',
    'Avoid "All of the above", avoid Markdown "|", and avoid meta-references.',
  ].join('\n');

  const sourcePayload = (
    trimmedCourse ||
    existingStudyData.generatedCourseContent ||
    existingStudyData.courseText ||
    cleanSubject
  ).slice(0, 18000);

  try {
    const aiRes = await runSmartAiJson<{ qcmQuestions?: StudyQcmQuestion[] }>(
      `Subject: ${cleanSubject}\n\nRaw Course Material:\n${sourcePayload}`,
      systemPrompt,
      { lang, source: 'study', maxTokens: 2800, temperature: 0.3 }
    );

    if (aiRes?.data && Array.isArray(aiRes.data.qcmQuestions)) {
      const cleanBatch = aiRes.data.qcmQuestions.filter((q) =>
        isValidPedagogicalQcmItem(q, existingStudyData.docType)
      );
      if (cleanBatch.length > 0) {
        const mapped: StudyQcmQuestion[] = cleanBatch.map((q, i) => ({
          id: `moz_qcm_${Date.now()}_${i}`,
          question: sanitizeStudyOutputText(q.question),
          options: q.options.slice(0, 4).map((o) => sanitizeStudyOutputText(o)),
          correctIndex: Math.max(0, Math.min(3, Number(q.correctIndex) || 0)),
          explanation: sanitizeStudyOutputText(q.explanation) || '',
          intuitiveExplanation: q.intuitiveExplanation
            ? sanitizeStudyOutputText(q.intuitiveExplanation)
            : undefined,
          keyFormulaOrMechanism: q.keyFormulaOrMechanism
            ? sanitizeStudyOutputText(q.keyFormulaOrMechanism)
            : undefined,
          distractorReasons: Array.isArray(q.distractorReasons)
            ? q.distractorReasons.slice(0, 4).map((r) => sanitizeStudyOutputText(r))
            : undefined,
          conceptTag: q.conceptTag ? sanitizeStudyOutputText(q.conceptTag) : undefined,
          chapterTitle: q.chapterTitle
            ? sanitizeStudyOutputText(q.chapterTitle)
            : parsedChapters[i % Math.max(1, parsedChapters.length)]?.title || cleanSubject,
          chapterId: parsedChapters[i % Math.max(1, parsedChapters.length)]?.id,
        }));

        const nextStudy: StudyDataset = {
          ...existingStudyData,
          subject: cleanSubject,
          courseText: trimmedCourse
            ? `${existingStudyData.courseText ? `${existingStudyData.courseText}\n\n` : ''}${trimmedCourse}`.slice(0, 80000)
            : existingStudyData.courseText,
          chapters:
            parsedChapters.length > 0 ? parsedChapters : existingStudyData.chapters,
          qcmQuestions: mapped,
          examQcm: mapped,
        };
        return { studyData: nextStudy, usedAi: true, questionCount: mapped.length };
      }
    }
  } catch {
    // Fall back cleanly to deterministic local exam generation
  }

  const mem = getScopedLearningMemory(cleanSubject, parsedChapters);
  const localBatch = generateLocalBatchItems({
    module: 'qcm',
    subject: cleanSubject,
    chapters: parsedChapters,
    wikiKnowledge: existingStudyData.wikiKnowledge || [],
    count,
    excludeSet: new Set<string>(),
    difficulty: mem.difficulty,
    weakConcepts: mem.weakConcepts,
    lang,
    seedOffset: Date.now() % 97,
  });

  const generated = localBatch.qcmQuestions || existingStudyData.qcmQuestions;
  const nextStudy: StudyDataset = {
    ...existingStudyData,
    subject: cleanSubject,
    courseText: trimmedCourse
      ? `${existingStudyData.courseText ? `${existingStudyData.courseText}\n\n` : ''}${trimmedCourse}`.slice(0, 80000)
      : existingStudyData.courseText,
    chapters: parsedChapters.length > 0 ? parsedChapters : existingStudyData.chapters,
    qcmQuestions: generated,
    examQcm: generated,
  };
  return { studyData: nextStudy, usedAi: false, questionCount: generated.length };
}


