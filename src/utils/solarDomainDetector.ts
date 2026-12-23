import type { SolarDomainKey } from '../types/maestro';

const DOMAIN_KEYWORDS: Record<Exclude<SolarDomainKey, 'general'>, string[]> = {
  engineering: [
    'voiture', 'vehicule', 'véhicule', 'auto', 'automobile', 'moteur', 'batterie',
    'chassis', 'châssis', 'carrosserie', 'frein', 'suspension', 'homologation',
    'electrique', 'électrique', 'prototype', 'cao', 'cad', 'robot', 'drone',
    'hardware', 'machine', 'capteur', 'pcb', 'usine', 'mecanique', 'mécanique',
    'car', 'vehicle', 'automotive', 'engine', 'battery', 'manufacturing', 'mechanical',
    'robotic', 'embedded', '汽车', '车辆', '发动机', '电池', '底盘', '硬件', '机械', '原型',
  ],
  software: [
    'app', 'application', 'site', 'web', 'saas', 'api', 'logiciel', 'code',
    'backend', 'frontend', 'react', 'node', 'python', 'database', 'cloud',
    'mobile', 'ios', 'android', 'devops', 'software', 'platform', 'webapp',
    '软件', '应用', '网站', '平台', '接口', '开发', '云端',
  ],
  finance: [
    'budget', 'finance', 'compta', 'comptabilite', 'comptabilité', 'bilan',
    'tresorerie', 'trésorerie', 'investissement', 'levée', 'levee', 'valorisation',
    'fiscal', 'audit', 'tarif', 'rentabilite', 'rentabilité', 'fonds',
    'ipo', 'ipos', 'cac40', 'cac 40', 'sbf120', 'sbf 120', 'euronext', 'nasdaq',
    'nyse', 'sp500', 'dax', 'ftse', 'bourse', 'boursier', 'boursiere', 'action',
    'actions', 'dividende', 'capitalisation', 'introduction en bourse', 'amf',
    'prospectus', 'm&a', 'lbo', 'dcf', 'obligation', 'obligations', 'marches',
    'accounting', 'valuation', 'funding', 'forecast', 'revenue', 'margin',
    'equity', 'stock', 'listing', 'shares', 'securities',
    '财务', '预算', '审计', '融资', '会计', '估值', '现金流', '上市', '新股', '股票', '证券',
  ],
  research: [
    'memoire', 'mémoire', 'these', 'thèse', 'recherche', 'etude', 'étude',
    'bibliographie', 'hypothese', 'hypothèse', 'dataset', 'experience', 'expérience',
    'statistique', 'article', 'revue', 'econometrie', 'économétrie', 'laboratoire',
    'thesis', 'research', 'study', 'paper', 'literature', 'experiment', 'survey',
    '论文', '研究', '实验', '文献', '调研', '课题',
  ],
  event: [
    'evenement', 'événement', 'conference', 'conférence', 'festival', 'salon',
    'concert', 'mariage', 'seminaire', 'séminaire', 'sommet', 'exhibition',
    'billetterie', 'scène', 'scene', 'traiteur', 'logistique', 'soiree', 'soirée',
    'event', 'summit', 'conference', 'venue', 'ticketing', 'catering',
    '活动', '会议', '峰会', '展览', '演出', '场地', '票务',
  ],
};

function normalizeMatchText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function detectSolarDomain(text: string): SolarDomainKey {
  const norm = normalizeMatchText(text);
  let best: SolarDomainKey = 'general';
  let bestScore = 0;

  (Object.keys(DOMAIN_KEYWORDS) as Array<Exclude<SolarDomainKey, 'general'>>).forEach(
    (domain) => {
      let score = 0;
      for (const kw of DOMAIN_KEYWORDS[domain]) {
        const normKw = normalizeMatchText(kw);
        if (normKw.length <= 3) {
          const escaped = normKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          if (new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`).test(norm)) {
            score += 2;
          }
        } else if (norm.includes(normKw)) {
          score += normKw.length >= 6 ? 3 : 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = domain;
      }
    }
  );

  return bestScore > 0 ? best : 'general';
}
