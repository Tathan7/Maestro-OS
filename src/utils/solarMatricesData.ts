import type {
  ProjectRiskItem,
  ProjectTemplateKey,
  SolarDomainKey,
  SolarTaskResource,
} from '../types/maestro';

export interface LocalizedString {
  fr: string;
  en: string;
  zh: string;
}

export interface SubSeed {
  name: LocalizedString;
  objective: LocalizedString;
  deliverable: LocalizedString;
  steps: { fr: string[]; en: string[]; zh: string[] };
  constraints: { fr: string[]; en: string[]; zh: string[] };
  weeks: [number, number];
  resources: Array<{
    title: LocalizedString;
    type: SolarTaskResource['type'];
    queryOrUrl: string;
  }>;
  keywords: string[];
}

export interface PoleSeed {
  name: LocalizedString;
  role: LocalizedString;
  weight: number;
  subSpheres: SubSeed[];
}

export interface DomainMatrix {
  key: SolarDomainKey;
  templateFallback: ProjectTemplateKey;
  label: LocalizedString;
  summary: LocalizedString;
  poles: PoleSeed[];
  risks: Array<{
    label: LocalizedString;
    severity: ProjectRiskItem['severity'];
    mitigation: LocalizedString;
  }>;
  resources: Array<{
    role: LocalizedString;
    allocation: LocalizedString;
  }>;
}

function docUrl(query: string): string {
  return `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;
}

export const DOMAIN_MATRICES: Record<SolarDomainKey, DomainMatrix> = {
  engineering: {
    key: 'engineering',
    templateFallback: 'custom',
    label: { fr: 'Ingénierie & Produit Physique', en: 'Engineering & Hardware', zh: '工程与硬件制造' },
    summary: {
      fr: 'Système industriel complet couvrant cadrage, architecture CAO/systèmes, chaîne d’approvisionnement, prototypage, essais et homologation.',
      en: 'Complete engineering program covering requirements, CAD/system architecture, supply chain, prototyping, validation testing, and certification.',
      zh: '涵盖需求定义、CAD/系统架构、供应链采购、样机制造、台架测试与合规认证的完整工程体系。',
    },
    poles: [
      {
        name: { fr: 'Cahier des charges & Marché', en: 'Requirements & Market', zh: '需求规格与市场定位' },
        role: { fr: 'Spécifications techniques, cible et budget', en: 'Specs, target user and budget envelope', zh: '定义技术指标、目标用户与成本边界' },
        weight: 16,
        subSpheres: [
          {
            name: { fr: 'Spécifications fonctionnelles', en: 'Functional specifications', zh: '功能与性能规格书' },
            objective: { fr: 'Fixer autonomie, masse, vitesse, capacité, sécurité et coût cible.', en: 'Lock range, weight, speed, capacity, safety, and target BOM cost.', zh: '锁定续航、重量、性能、安全等级与目标BOM成本。' },
            deliverable: { fr: 'Dossier de spécifications version 1.0 signé.', en: 'Signed specifications baseline v1.0.', zh: '签署版需求规格说明书 v1.0。' },
            steps: {
              fr: ['Recenser les usages clés et profils conducteurs/utilisateurs.', 'Chiffrer les exigences de performance, sécurité et durabilité.', 'Valider la matrice exigence-coût (trade-offs).', 'Geler la révision 1.0 avant lancement CAO.'],
              en: ['Document core usage scenarios and duty cycles.', 'Quantify performance, safety, and durability targets.', 'Balance requirements against target unit cost.', 'Freeze baseline v1.0 prior to CAD kickoff.'],
              zh: ['梳理核心使用场景与工况循环。', '量化性能、安全及耐久性指标。', '完成需求与单件成本的权衡分析。', '在CAD启动前冻结v1.0基线。'],
            },
            constraints: {
              fr: ['Respect de l’enveloppe budgétaire unitaire.', 'Conformité dès la conception aux normes de sécurité routière/produit.'],
              en: ['Strict unit BOM cost ceiling.', 'Compliance-by-design with target safety regulations.'],
              zh: ['严控单机BOM成本上限。', '从设计源头满足目标市场安全法规。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'ISO 26262 — Sécurité fonctionnelle automobile', en: 'ISO 26262 — Automotive Functional Safety', zh: 'ISO 26262 汽车功能安全标准' }, type: 'standard', queryOrUrl: 'https://www.iso.org/standard/68383.html' },
              { title: { fr: 'Guide V-Model ingénierie systèmes', en: 'Systems Engineering V-Model Guide', zh: '系统工程V模型实践指南' }, type: 'guide', queryOrUrl: docUrl('systems engineering V-model automotive specification template') },
            ],
            keywords: ['cahier', 'specs', 'bom', 'exigences'],
          },
          {
            name: { fr: 'Étude réglementaire & normes', en: 'Regulatory & Standards Matrix', zh: '法规与认证矩阵' },
            objective: { fr: 'Identifier toutes les directives d’homologation avant le design détaillé.', en: 'Map every mandatory homologation directive before detailed design.', zh: '在详细设计前锁定全部强制性认证指令。' },
            deliverable: { fr: 'Matrice réglementaire (UN/ECE, CE, sécurité électrique).', en: 'Compliance matrix (UN/ECE, CE, electrical safety).', zh: '法规合规对照表（UN/ECE、CE、电气安全）。' },
            steps: {
              fr: ['Lister les marchés géographiques cibles.', 'Identifier les tests obligatoires (crash, CEM, batterie).', 'Associer chaque norme à un livrable de preuve.'],
              en: ['Confirm target release jurisdictions.', 'List mandatory crash, EMC, and battery tests.', 'Assign verification evidence for each clause.'],
              zh: ['确认目标上市地区与准入规则。', '列出碰撞、EMC及电池强制测试项。', '为每项条款绑定验证证据。'],
            },
            constraints: {
              fr: ['Délais de passage en laboratoire accrédité (4 à 12 semaines).', 'Exigences de traçabilité documentaire strictes.'],
              en: ['Accredited lab lead times (4 to 12 weeks).', 'Strict documentation traceability rules.'],
              zh: ['认可实验室排期较长（4至12周）。', '需要完整的文档追溯链。'],
            },
            weeks: [1, 3],
            resources: [
              { title: { fr: 'Règlements UNECE Véhicules', en: 'UNECE Vehicle Regulations', zh: 'UNECE 车辆技术法规目录' }, type: 'standard', queryOrUrl: 'https://unece.org/transport/vehicle-regulations' },
              { title: { fr: 'Checklist homologation & CEM', en: 'Homologation & EMC Checklist', zh: '整车认证与EMC核查表' }, type: 'checklist', queryOrUrl: docUrl('automotive homologation EMC UNECE R10 checklist') },
            ],
            keywords: ['normes', 'homologation', 'ece', 'securite'],
          },
          {
            name: { fr: 'Budget cible & Plan industriel', en: 'Target Budget & Capex Plan', zh: '成本预算与产能规划' },
            objective: { fr: 'Modéliser BOM, outillages, essais et coûts d’industrialisation.', en: 'Model BOM, tooling, validation labs, and ramp-up costs.', zh: '核算物料清单、模具夹具、测试与量产爬坡投入。' },
            deliverable: { fr: 'Budget consolidé CAPEX/OPEX par jalon.', en: 'Consolidated CAPEX/OPEX budget by gate.', zh: '分阶段CAPEX/OPEX预算表。' },
            steps: {
              fr: ['Chiffrer les composants critiques auprès de 3 fournisseurs.', 'Intégrer la marge de réserve essais (15 %).', 'Définir le seuil de rentabilité et le calendrier de trésorerie.'],
              en: ['Benchmark critical subsystems across 3 suppliers.', 'Include a 15% validation contingency buffer.', 'Map break-even volume and cashflow gates.'],
              zh: ['向至少3家供应商询价核心子系统。', '预留15%的测试与变更应急预算。', '测算盈亏平衡点与现金流节点。'],
            },
            constraints: {
              fr: ['Volatilité des coûts matières et batteries.', 'Financement par jalons de validation technique.'],
              en: ['Raw material and battery cell price volatility.', 'Funding tied to technical gate reviews.'],
              zh: ['原材料及电芯价格波动风险。', '资金释放与技术评审节点挂钩。'],
            },
            weeks: [2, 3],
            resources: [
              { title: { fr: 'Modèle BOM matériel industriel', en: 'Hardware BOM Costing Guide', zh: '硬件BOM成本核算指南' }, type: 'guide', queryOrUrl: docUrl('hardware manufacturing BOM tooling capex model guide') },
            ],
            keywords: ['budget', 'capex', 'bom', 'rentabilite'],
          },
        ],
      },
      {
        name: { fr: 'Architecture & CAO', en: 'Architecture & CAD Design', zh: '整车架构与CAD设计' },
        role: { fr: 'Châssis, groupe motopropulseur, énergie et ergonomie', en: 'Chassis, powertrain, energy storage and packaging', zh: '底盘、动力总成、能源系统与总布置' },
        weight: 22,
        subSpheres: [
          {
            name: { fr: 'Châssis, structure & CAO 3D', en: 'Chassis & 3D CAD Structure', zh: '底盘结构与三维CAD' },
            objective: { fr: 'Concevoir une structure rigide, légère et fabricable en série.', en: 'Design a stiff, lightweight, manufacturable chassis structure.', zh: '设计兼顾刚度、轻量化与可制造性的底盘结构。' },
            deliverable: { fr: 'Assemblage CAO 3D complet + calculs éléments finis (FEA).', en: 'Full 3D CAD assembly plus FEA structural report.', zh: '完整3D CAD装配体与有限元分析(FEA)报告。' },
            steps: {
              fr: ['Définir l’enveloppe d’implantation et les points d’ancrage.', 'Modéliser le châssis, suspensions et zones de déformation.', 'Lancer les simulations FEA statiques et modales.', 'Corriger les concentrations de contraintes et exporter les plans ISO.'],
              en: ['Lock hardpoints and packaging envelope.', 'Model frame, suspension mounts, and crumple zones.', 'Run static and modal FEA simulations.', 'Resolve stress peaks and release ISO drawings.'],
              zh: ['锁定硬点坐标与总布置空间。', '建模车架、悬架安装点与溃缩吸能区。', '执行静态与模态有限元仿真。', '消除应力集中并输出ISO工程图。'],
            },
            constraints: {
              fr: ['Tolérances géométriques adaptées au soudage/usinage.', 'Compatibilité avec les procédés d’assemblage retenus.'],
              en: ['GD&T tolerances aligned with welding/machining capability.', 'Design-for-Manufacturing (DFM) sign-off required.'],
              zh: ['形位公差需匹配焊接与机加工能力。', '必须通过面向制造设计(DFM)评审。'],
            },
            weeks: [3, 6],
            resources: [
              { title: { fr: 'Guide DFM / DFA fabrication mécanique', en: 'DFM / DFA Mechanical Design Guide', zh: 'DFM/DFA 机械制造设计指南' }, type: 'guide', queryOrUrl: docUrl('DFM DFA mechanical chassis CAD GD&T guide') },
              { title: { fr: 'Revue conception structurelle FEA', en: 'FEA Structural Verification Checklist', zh: 'FEA结构仿真校验清单' }, type: 'checklist', queryOrUrl: docUrl('FEA structural validation checklist automotive frame') },
            ],
            keywords: ['chassis', 'cao', 'fea', 'structure'],
          },
          {
            name: { fr: 'Motorisation & Système énergie', en: 'Powertrain & Energy System', zh: '动力总成与能源系统' },
            objective: { fr: 'Dimensionner moteur, transmission, batterie/réservoir et thermique.', en: 'Size motor, drivetrain, battery/fuel pack, and thermal management.', zh: '完成电机、传动、电池/供能包与热管理匹配设计。' },
            deliverable: { fr: 'Schéma d’architecture énergétique et bilan thermique.', en: 'Energy architecture diagram and thermal budget.', zh: '能源系统架构图与热平衡核算报告。' },
            steps: {
              fr: ['Simuler les profils de couple/puissance sur cycle standard.', 'Dimensionner la capacité énergétique et la tension nominale.', 'Concevoir la boucle de refroidissement et protections BMS.', 'Valider l’accessibilité de maintenance haute/basse tension.'],
              en: ['Simulate torque/power demand over target drive cycles.', 'Size pack capacity and nominal system voltage.', 'Engineer cooling loop and BMS safety cutoffs.', 'Verify service disconnect and maintenance access.'],
              zh: ['基于目标工况仿真扭矩与功率需求。', '确定电池容量与额定母线电压。', '设计冷却回路与BMS安全保护策略。', '核验维修开关与检修可达性。'],
            },
            constraints: {
              fr: ['Isolation électrique haute tension et prévention emballement thermique.', 'Disponibilité effective des cellules et contrôleurs.'],
              en: ['HV electrical isolation and thermal runaway mitigation.', 'Confirmed lead time for cells and inverters.'],
              zh: ['满足高压绝缘与热失控防护标准。', '确认电芯与电控供应商真实交期。'],
            },
            weeks: [4, 7],
            resources: [
              { title: { fr: 'Norme UN 38.3 Transport batteries lithium', en: 'UN 38.3 Lithium Battery Testing', zh: 'UN 38.3 锂电池运输安全标准' }, type: 'standard', queryOrUrl: docUrl('UN 38.3 lithium battery pack safety standard') },
            ],
            keywords: ['moteur', 'batterie', 'bms', 'thermique'],
          },
          {
            name: { fr: 'Électronique embarquée & Logiciel', en: 'Embedded Electronics & Firmware', zh: '车载电子与嵌入式固件' },
            objective: { fr: 'Définir calculateurs, bus CAN, faisceaux et IHM tableau de bord.', en: 'Architect ECUs, CAN bus, wiring harness, and driver HMI.', zh: '规划控制器、CAN总线、线束拓扑与交互仪表。' },
            deliverable: { fr: 'Schéma électrique unifilaire et matrice de signaux CAN.', en: 'Wiring harness schematic and CAN signal matrix.', zh: '整车线束原理图与CAN信号矩阵。' },
            steps: {
              fr: ['Établir la liste des capteurs, actionneurs et tensions.', 'Dessiner le faisceau avec fusibles, relais et blindages.', 'Spécifier la logique de sécurité (modes dégradés).'],
              en: ['Inventory all sensors, actuators, and power rails.', 'Route harness with fusing, relays, and EMI shielding.', 'Define fault-handling and limp-home state machine.'],
              zh: ['梳理全部传感器、执行器及供电等级。', '完成含保险、继电器及屏蔽层的线束设计。', '定义故障诊断与跛行保护逻辑。'],
            },
            constraints: {
              fr: ['Protection IP67 sur connecteurs exposés.', 'Séparation physique des faisceaux puissance et signal.'],
              en: ['IP67 ingress protection on exposed connectors.', 'Physical separation of HV power and signal bundles.'],
              zh: ['外露接插件需达IP67防护等级。', '高压动力线与低压信号线须物理隔离。'],
            },
            weeks: [4, 7],
            resources: [
              { title: { fr: 'Spécification bus CAN ISO 11898', en: 'ISO 11898 CAN Bus Standard', zh: 'ISO 11898 CAN总线规范' }, type: 'standard', queryOrUrl: 'https://www.iso.org/standard/63648.html' },
            ],
            keywords: ['can', 'faisceau', 'ecu', 'electronique'],
          },
        ],
      },
      {
        name: { fr: 'Sourcing & Fournisseurs', en: 'Supply Chain & Sourcing', zh: '供应链与采购开发' },
        role: { fr: 'Appels d’offres, outillages et qualification pièces', en: 'RFQs, tooling kickoff and component qualification', zh: '询价定点、模具启动与零件准入' },
        weight: 16,
        subSpheres: [
          {
            name: { fr: 'Liste BOM & Appels d’offres (RFQ)', en: 'BOM Freeze & Supplier RFQs', zh: 'BOM锁定与供应商询价' },
            objective: { fr: 'Sécuriser coûts, délais et qualité pour tous les sous-ensembles.', en: 'Lock cost, lead time, and quality terms for critical parts.', zh: '锁定核心部件价格、交期与质量协议。' },
            deliverable: { fr: 'Tableau comparatif RFQ + commandes prototypes émises.', en: 'RFQ scoring matrix and prototype POs issued.', zh: 'RFQ评标矩阵及样件采购订单。' },
            steps: {
              fr: ['Classer les pièces (make vs buy) selon délai critique.', 'Consulter 2 à 3 fournisseurs par lot stratégique.', 'Valider garanties, incoterms et plans d’assurance qualité.'],
              en: ['Classify make-vs-buy items by critical lead time.', 'Solicit 2–3 quotes per strategic subsystem.', 'Confirm warranties, Incoterms, and quality plans.'],
              zh: ['按长周期属性划分自制与外购件。', '对关键子系统邀标2至3家供应商。', '确认质保条款、贸易术语及质量计划。'],
            },
            constraints: {
              fr: ['Quantités minimales de commande (MOQ).', 'Risque de mono-source sur composants électroniques.'],
              en: ['Minimum order quantities (MOQ).', 'Single-source risk on specialized silicon.'],
              zh: ['关注最小起订量(MOQ)限制。', '防范专用芯片单一来源风险。'],
            },
            weeks: [6, 9],
            resources: [
              { title: { fr: 'Référentiel qualité fournisseur PPAP / IATF', en: 'PPAP & IATF 16949 Overview', zh: 'PPAP与IATF 16949质量体系简介' }, type: 'standard', queryOrUrl: docUrl('IATF 16949 PPAP automotive supplier checklist') },
            ],
            keywords: ['sourcing', 'rfq', 'fournisseur', 'moq'],
          },
          {
            name: { fr: 'Fabrication des outillages & gabarits', en: 'Tooling & Assembly Jigs', zh: '工装夹具与模具制备' },
            objective: { fr: 'Assurer répétabilité géométrique dès les premiers prototypes.', en: 'Guarantee repeatable geometry from the first prototype build.', zh: '确保首轮样机装配的几何一致性。' },
            deliverable: { fr: 'Gabarits soudure/assemblage et rapport dimensionnel.', en: 'Welding/assembly jigs and dimensional check sheet.', zh: '焊接装配夹具及尺寸检测报告。' },
            steps: {
              fr: ['Concevoir les gabarits de positionnement rapides.', 'Contrôler les premières pièces usinées/moulées (FAI).', 'Documenter les tolérances de contrôle réception.'],
              en: ['Design modular assembly and welding fixtures.', 'Execute First Article Inspection (FAI).', 'Publish incoming QC measurement sheet.'],
              zh: ['设计模块化装配与焊接定位夹具。', '开展首件检验(FAI)。', '发布来料检验标准卡。'],
            },
            constraints: {
              fr: ['Toute modification CAO après lancement moule coûte cher.', 'Aligner les tolérances entre pièces fournisseurs.'],
              en: ['Late CAD edits after tooling release are costly.', 'Maintain tolerance stack-up across mating parts.'],
              zh: ['开模后变更设计将产生高额修模费。', '严格控制配合零件尺寸链公差。'],
            },
            weeks: [8, 11],
            resources: [
              { title: { fr: 'Protocole First Article Inspection (FAI)', en: 'First Article Inspection (FAI) Guide', zh: '首件检验(FAI)执行指南' }, type: 'checklist', queryOrUrl: docUrl('first article inspection FAI manufacturing template') },
            ],
            keywords: ['outillage', 'gabarit', 'fai', 'usinage'],
          },
        ],
      },
      {
        name: { fr: 'Prototypage & Assemblage', en: 'Prototyping & Build', zh: '样机试制与总装' },
        role: { fr: 'Montage mulet fonctionnel et prototype complet', en: 'Functional mule and full vehicle prototype build', zh: '功能验证车与完整样机装配' },
        weight: 18,
        subSpheres: [
          {
            name: { fr: 'Assemblage mécanique & faisceaux', en: 'Mechanical & Harness Assembly', zh: '机械总装与线束铺设' },
            objective: { fr: 'Produire un prototype roulant/fonctionnel entièrement documenté.', en: 'Build a fully documented working prototype unit.', zh: '完成可运行且过程全记录的样机总装。' },
            deliverable: { fr: 'Prototype #1 assemblé avec fiche de couples de serrage.', en: 'Prototype #1 with signed torque and continuity log.', zh: '1号样机及力矩与导通测试记录表。' },
            steps: {
              fr: ['Contrôler la complétude des lots pièces avant montage.', 'Monter châssis, suspensions, motorisation et faisceaux.', 'Enregistrer couples de serrage, masses et photos d’écarts.'],
              en: ['Verify kit completeness prior to build start.', 'Assemble chassis, drivetrain, and wiring harness.', 'Log torque values, corner weights, and build issues.'],
              zh: ['总装前执行齐套性清点。', '依次装配底盘、动力及线束系统。', '记录拧紧力矩、轴荷重量与装配问题单。'],
            },
            constraints: {
              fr: ['Consignes de sécurité atelier (consignation électrique).', 'Gestion stricte des révisions de pièces.'],
              en: ['Workshop HV lockout/tagout safety procedures.', 'Strict part revision control during assembly.'],
              zh: ['严格遵守车间高压断电上锁规程。', '试制期间严控零件图纸版本。'],
            },
            weeks: [10, 13],
            resources: [
              { title: { fr: 'Checklist sécurité mise sous tension', en: 'HV Power-Up Safety Checklist', zh: '高压首次上电安全核查表' }, type: 'checklist', queryOrUrl: docUrl('high voltage EV prototype power-up safety checklist') },
            ],
            keywords: ['prototype', 'assemblage', 'montage', 'serrage'],
          },
          {
            name: { fr: 'Mise au point & calibration', en: 'Calibration & Bring-Up', zh: '系统联调与参数标定' },
            objective: { fr: 'Stabiliser contrôleur, capteurs, freinage et confort dynamique.', en: 'Tune controller, sensors, braking balance, and ride response.', zh: '标定控制器、传感器、制动分配与动态响应。' },
            deliverable: { fr: 'Jeu de paramètres validé et journal de télémétrie.', en: 'Validated calibration file and telemetry logs.', zh: '冻结标定参数包与遥测数据日志。' },
            steps: {
              fr: ['Tester chaque sous-système isolément à faible charge.', 'Réaliser la mise en route intégrée sur banc.', 'Ajuster les lois de commande et seuils d’alarme.'],
              en: ['Bench-test each subsystem at reduced load.', 'Perform integrated bring-up on rollers or stand.', 'Tune control loops and diagnostic thresholds.'],
              zh: ['在低负载条件下逐个验证子系统。', '在台架上完成整机联合上电测试。', '优化控制曲线与故障告警阈值。'],
            },
            constraints: {
              fr: ['Présence d’un dispositif d’arrêt d’urgence matériel.', 'Sauvegarde versionnée de chaque firmware testé.'],
              en: ['Hardware emergency stop always active.', 'Versioned archive of every flashed firmware.'],
              zh: ['现场必须配置物理急停开关。', '对每次刷写固件建立版本归档。'],
            },
            weeks: [12, 14],
            resources: [
              { title: { fr: 'Bonnes pratiques test HIL & banc', en: 'HIL & Bench Testing Practices', zh: 'HIL与台架联调最佳实践' }, type: 'guide', queryOrUrl: docUrl('hardware in the loop HIL automotive calibration guide') },
            ],
            keywords: ['calibration', 'firmware', 'banc', 'telemetrie'],
          },
        ],
      },
      {
        name: { fr: 'Essais, Validation & Sécurité', en: 'Testing, Validation & Safety', zh: '试验验证与安全测试' },
        role: { fr: 'Tests endurance, sécurité, conformité et certification', en: 'Endurance, safety, compliance and certification trials', zh: '耐久、安全、合规及第三方认证试验' },
        weight: 16,
        subSpheres: [
          {
            name: { fr: 'Plan d’essais & endurance', en: 'DVP&R Test Plan & Endurance', zh: 'DVP&R试验计划与耐久测试' },
            objective: { fr: 'Vérifier la fiabilité réelle face au cahier des charges initial.', en: 'Prove reliability against every baseline specification.', zh: '对照初始规格书验证整机真实可靠性。' },
            deliverable: { fr: 'Rapport d’essais DVP&R avec clôture des défauts critiques.', en: 'DVP&R report with zero open critical defects.', zh: 'DVP&R验证报告（重大缺陷清零）。' },
            steps: {
              fr: ['Exécuter les tests thermiques, vibrations et étanchéité.', 'Conduire les roulages/cycles d’endurance accélérés.', 'Corriger et retester toute défaillance de sévérité élevée.'],
              en: ['Run thermal, vibration, and ingress tests.', 'Execute accelerated endurance cycles.', 'Fix and re-verify every high-severity defect.'],
              zh: ['执行热冲击、振动与防水密封试验。', '开展加速耐久循环测试。', '闭环整改并复测所有高严重度缺陷。'],
            },
            constraints: {
              fr: ['Piste/laboratoire réservé plusieurs semaines à l’avance.', 'Instrumentation calibrée requise pour validation formelle.'],
              en: ['Track/lab booking required weeks ahead.', 'Calibrated instrumentation needed for formal sign-off.'],
              zh: ['试验场地与实验室需提前数周预约。', '正式验收须使用经校准测试设备。'],
            },
            weeks: [14, 17],
            resources: [
              { title: { fr: 'Méthode DVP&R validation produit', en: 'DVP&R Validation Matrix Guide', zh: 'DVP&R设计验证计划指南' }, type: 'doc', queryOrUrl: docUrl('DVP&R design verification plan report automotive') },
            ],
            keywords: ['dvpr', 'endurance', 'vibration', 'fiabilite'],
          },
          {
            name: { fr: 'Dossier d’homologation final', en: 'Final Certification Dossier', zh: '最终认证申报档案' },
            objective: { fr: 'Obtenir l’autorisation de mise sur le marché / circulation.', en: 'Obtain formal regulatory approval for release.', zh: '取得正式上市或上路合规许可。' },
            deliverable: { fr: 'Certificats d’essais officiels et déclaration de conformité.', en: 'Official test certificates and declaration of conformity.', zh: '官方检测证书与合规声明文件。' },
            steps: {
              fr: ['Compiler plans, calculs, notices et rapports de labo.', 'Déposer le dossier auprès de l’organisme notifié.', 'Traiter les remarques finales d’audit.'],
              en: ['Compile drawings, manuals, and accredited lab reports.', 'Submit dossier to the notified body.', 'Close any final audit findings.'],
              zh: ['汇编图纸、说明书与权威检测报告。', '向认证机构提交完整申报资料。', '逐项闭环最终审核意见。'],
            },
            constraints: {
              fr: ['Aucune modification structurelle majeure après soumission.', 'Notice sécurité multilingue obligatoire.'],
              en: ['No major structural changes after submission.', 'Multilingual safety manual required.'],
              zh: ['提交后禁止重大结构性变更。', '必须随附多语言安全操作手册。'],
            },
            weeks: [16, 19],
            resources: [
              { title: { fr: 'Checklist dossier de conformité CE / Auto', en: 'Technical File Compliance Checklist', zh: '合规技术档案审查清单' }, type: 'checklist', queryOrUrl: docUrl('EU vehicle type approval technical dossier checklist') },
            ],
            keywords: ['certification', 'audit', 'conformite', 'notice'],
          },
        ],
      },
      {
        name: { fr: 'Industrialisation & Lancement', en: 'Production & Launch', zh: '小批试产与发布' },
        role: { fr: 'Pré-série, qualité, distribution et support après-vente', en: 'Pilot run, QA gates, distribution and after-sales', zh: '小批试制、质控放行、交付与售后' },
        weight: 12,
        subSpheres: [
          {
            name: { fr: 'Pré-série & contrôle qualité', en: 'Pilot Run & Quality Gates', zh: '小批试产与质量门禁' },
            objective: { fr: 'Valider cadence d’assemblage, coût réel et taux de rebut.', en: 'Validate assembly takt time, true cost, and yield.', zh: '验证装配节拍、真实单件成本与直通率。' },
            deliverable: { fr: 'Lot pilote validé (5 à 20 unités) + gamme d’assemblage.', en: 'Validated pilot batch and standard operating procedures.', zh: '通过验收的试产批次与标准作业指导书(SOP)。' },
            steps: {
              fr: ['Rédiger les gammes de montage pas-à-pas illustrées.', 'Mesurer temps de cycle et non-conformités.', 'Mettre en place le contrôle final de sortie de ligne.'],
              en: ['Publish illustrated step-by-step SOPs.', 'Measure cycle time and defect rates.', 'Deploy end-of-line QC checklist.'],
              zh: ['编写图文并茂的分步装配SOP。', '统计各工位节拍与不良品率。', '部署下线终检放行表。'],
            },
            constraints: {
              fr: ['Formation des opérateurs aux consignes sécurité.', 'Traçabilité par numéro de série dès la pré-série.'],
              en: ['Operator safety training completed prior to line start.', 'Serial number traceability active from pilot batch.'],
              zh: ['产线操作人员须先通过安全培训。', '试产起即启用整机序列号追溯。'],
            },
            weeks: [18, 21],
            resources: [
              { title: { fr: 'Guide AMDEC / PFMEA ligne de montage', en: 'PFMEA Process Quality Guide', zh: 'PFMEA 工艺风险分析指南' }, type: 'guide', queryOrUrl: docUrl('PFMEA assembly line quality control guide') },
            ],
            keywords: ['preserie', 'sop', 'qualite', 'pfmea'],
          },
          {
            name: { fr: 'Distribution, formation & SAV', en: 'Delivery, Docs & After-Sales', zh: '交付体系与售后服务' },
            objective: { fr: 'Garantir livraison fiable, pièces détachées et maintenance.', en: 'Ensure smooth delivery, spare parts stock, and service.', zh: '保障稳定交付、备件库存与维修支持。' },
            deliverable: { fr: 'Kit client, plan de pièces détachées et protocole SAV.', en: 'Customer kit, spares list, and service SLA playbook.', zh: '用户交付包、备件清单与售后SLA手册。' },
            steps: {
              fr: ['Constituer un stock initial de pièces d’usure.', 'Rédiger le manuel d’entretien et de diagnostic.', 'Former l’équipe support et ouvrir les canaux de retour.'],
              en: ['Stock initial wear-and-tear spare parts.', 'Publish maintenance and diagnostic manual.', 'Train support staff and activate feedback tracking.'],
              zh: ['准备首批易损件安全备件库存。', '编写保养与故障排查手册。', '培训售后团队并启用反馈工单通道。'],
            },
            constraints: {
              fr: ['Délais d’expédition emballage spécialisé (batteries).', 'Suivi des campagnes de rappel préventif.'],
              en: ['Special hazardous shipping compliance for batteries.', 'Preventive recall traceability process.'],
              zh: ['电池产品须遵循危险品特种物流要求。', '建立预防性召回追溯机制。'],
            },
            weeks: [20, 22],
            resources: [
              { title: { fr: 'Guide documentation après-vente produit', en: 'After-Sales & Spares Playbook', zh: '硬件售后与备件管理手册' }, type: 'doc', queryOrUrl: docUrl('hardware after sales spare parts service manual checklist') },
            ],
            keywords: ['sav', 'pieces', 'livraison', 'maintenance'],
          },
        ],
      },
    ],
    risks: [
      {
        label: { fr: 'Retard fournisseur sur pièces à long délai (batterie, fonderie, puces)', en: 'Long-lead supplier delays (cells, tooling, chips)', zh: '长周期关键件延期（电芯、模具、芯片）' },
        severity: 'high',
        mitigation: { fr: 'Double sourcing qualifié et commandes prototypes anticipées dès la semaine 6.', en: 'Dual-source critical parts and place early POs by week 6.', zh: '关键部件双供应商备选，第6周提前下达样件单。' },
      },
      {
        label: { fr: 'Dépassement masse ou budget unitaire BOM', en: 'Weight or unit BOM cost overrun', zh: '整机超重或BOM成本超支' },
        severity: 'high',
        mitigation: { fr: 'Revue masse/coût hebdomadaire avec marge de 10 % réservée.', en: 'Weekly mass/cost budget gate with 10% reserve.', zh: '每周评审重量与成本预算，预留10%余量。' },
      },
      {
        label: { fr: 'Échec partiel en essai CEM ou sécurité', en: 'Partial EMC or safety lab failure', zh: 'EMC或安全实验室测试未通过' },
        severity: 'medium',
        mitigation: { fr: 'Pré-tests en laboratoire avant la campagne officielle.', en: 'Run pre-compliance scans before formal lab booking.', zh: '正式认证前先执行摸底预测试。' },
      },
    ],
    resources: [
      { role: { fr: 'Architecte Systèmes / Chef de projet', en: 'Systems Architect / PM', zh: '系统架构师 / 项目经理' }, allocation: { fr: '100 %', en: '100%', zh: '100%' } },
      { role: { fr: 'Ingénieurs CAO / Mécanique', en: 'CAD / Mechanical Engineers', zh: 'CAD / 结构工程师' }, allocation: { fr: '2 ETP', en: '2 FTE', zh: '2名全职' } },
      { role: { fr: 'Ingénieur Électrique / Embarqué', en: 'Electrical / Embedded Engineer', zh: '电气 / 嵌入式工程师' }, allocation: { fr: '1 ETP', en: '1 FTE', zh: '1名全职' } },
      { role: { fr: 'Responsable Achats & Qualité', en: 'Sourcing & Quality Lead', zh: '采购与质量负责人' }, allocation: { fr: '0,5 ETP', en: '0.5 FTE', zh: '0.5名' } },
    ],
  },

  software: {
    key: 'software',
    templateFallback: 'software',
    label: { fr: 'Logiciel & Produit Numérique', en: 'Software & Digital Product', zh: '软件与数字产品' },
    summary: {
      fr: 'Cycle complet de livraison logicielle : cadrage produit, architecture technique, développement, tests QA/sécurité, déploiement et suivi.',
      en: 'End-to-end software delivery covering product discovery, architecture, engineering, QA/security, deployment, and growth.',
      zh: '覆盖产品定义、架构设计、研发实现、测试安全、上线运维与指标复盘的完整软件交付体系。',
    },
    poles: [
      {
        name: { fr: 'Cadrage & Produit', en: 'Product & Discovery', zh: '需求与产品定义' },
        role: { fr: 'Périmètre MVP, parcours UX et KPI', en: 'MVP scope, UX flows and KPIs', zh: '定义MVP范围、交互流程与核心指标' },
        weight: 18,
        subSpheres: [
          {
            name: { fr: 'Spécifications MVP & Parcours', en: 'MVP Scope & User Flows', zh: 'MVP范围与用户流程' },
            objective: { fr: 'Délimiter les fonctionnalités critiques livrables rapidement.', en: 'Lock the core user journeys required for first release.', zh: '锁定首版上线必需的核心用户旅程。' },
            deliverable: { fr: 'PRD structuré + maquettes cliquables validées.', en: 'Structured PRD and approved interactive wireframes.', zh: '结构化PRD与通过评审的可交互原型。' },
            steps: {
              fr: ['Prioriser les cas d’usage selon la valeur utilisateur.', 'Dessiner les parcours principaux et états d’erreur.', 'Fixer les critères d’acceptation par écran.'],
              en: ['Rank use cases by user impact and effort.', 'Map primary flows plus empty/error states.', 'Write acceptance criteria per screen.'],
              zh: ['按用户价值与成本排序核心用例。', '绘制主流程及空态/异常状态。', '为每个页面制定验收标准。'],
            },
            constraints: {
              fr: ['Éviter la dérive de périmètre avant la v1.', 'Accessibilité clavier et contraste minimal AA.'],
              en: ['Prevent scope creep prior to v1 launch.', 'Meet keyboard navigation and AA contrast.'],
              zh: ['v1上线前严控需求蔓延。', '满足键盘操作与AA对比度标准。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'WCAG 2.2 Guide d’accessibilité', en: 'WCAG 2.2 Accessibility Standard', zh: 'WCAG 2.2 无障碍规范' }, type: 'standard', queryOrUrl: 'https://www.w3.org/TR/WCAG22/' },
            ],
            keywords: ['prd', 'mvp', 'ux', 'wireframe'],
          },
          {
            name: { fr: 'Modèle de données & Sécurité', en: 'Data Model & Privacy Design', zh: '数据建模与隐私安全' },
            objective: { fr: 'Concevoir un schéma propre, scalable et conforme RGPD.', en: 'Design a clean, scalable schema aligned with privacy rules.', zh: '设计可扩展且符合隐私规范的数据模型。' },
            deliverable: { fr: 'Schéma ERD, règles d’accès et registre de données.', en: 'ERD diagram, access matrix, and privacy inventory.', zh: 'ER图、权限矩阵与数据清单。' },
            steps: {
              fr: ['Identifier les entités, relations et index clés.', 'Définir les rôles et règles de cloisonnement par compte.', 'Prévoir rétention, export et suppression des données.'],
              en: ['Model entities, relations, and query indexes.', 'Define roles and tenant isolation rules.', 'Plan retention, export, and deletion flows.'],
              zh: ['定义核心实体、关联关系与索引。', '明确角色权限与多租户隔离策略。', '规划数据留存、导出与删除流程。'],
            },
            constraints: {
              fr: ['Moindre privilège sur chaque route API.', 'Zéro secret en clair côté client.'],
              en: ['Least-privilege enforcement on every API endpoint.', 'Zero hardcoded secrets in client code.'],
              zh: ['所有接口遵循最小权限原则。', '前端代码严禁硬编码密钥。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'OWASP Application Security Top 10', en: 'OWASP Top 10 Security Guide', zh: 'OWASP Top 10 安全标准' }, type: 'standard', queryOrUrl: 'https://owasp.org/www-project-top-ten/' },
            ],
            keywords: ['erd', 'rgpd', 'securite', 'auth'],
          },
        ],
      },
      {
        name: { fr: 'Architecture & Fondations', en: 'Architecture & Core Setup', zh: '技术架构与基建' },
        role: { fr: 'Stack, CI/CD, contrats API et design system', en: 'Stack, CI/CD, API contracts and UI kit', zh: '技术选型、CI/CD、接口契约与组件库' },
        weight: 20,
        subSpheres: [
          {
            name: { fr: 'Architecture technique & API', en: 'System Architecture & API Spec', zh: '系统架构与API契约' },
            objective: { fr: 'Valider la stack, les frontières de modules et les contrats REST/RPC.', en: 'Approve runtime stack, module boundaries, and API spec.', zh: '确定技术栈、模块边界与接口契约。' },
            deliverable: { fr: 'ADR d’architecture et spécification OpenAPI.', en: 'Architecture Decision Record and OpenAPI spec.', zh: '架构决策记录(ADR)与OpenAPI文档。' },
            steps: {
              fr: ['Choisir la stack selon la maintenabilité et la charge prévue.', 'Rédiger les contrats d’entrée/sortie et codes d’erreur.', 'Mettre en place le squelette de dépôt et linter strict.'],
              en: ['Select stack based on load and maintainability.', 'Document request/response schemas and errors.', 'Bootstrap repo with strict linting and types.'],
              zh: ['结合并发与可维护性确定技术栈。', '编写接口出入参与统一错误码。', '初始化仓库并启用严格类型检查。'],
            },
            constraints: {
              fr: ['Compatibilité déploiement cloud/conteneur.', 'Gestion claire des variables d’environnement.'],
              en: ['Container/cloud deployment readiness.', 'Clean separation of environment variables.'],
              zh: ['支持容器化与云端标准化部署。', '清晰管理环境变量配置。'],
            },
            weeks: [2, 3],
            resources: [
              { title: { fr: 'Spécification OpenAPI 3.1', en: 'OpenAPI 3.1 Specification', zh: 'OpenAPI 3.1 规范文档' }, type: 'doc', queryOrUrl: 'https://spec.openapis.org/oas/latest.html' },
            ],
            keywords: ['api', 'openapi', 'architecture', 'ci'],
          },
          {
            name: { fr: 'CI/CD & Environnements', en: 'CI/CD & Environments', zh: 'CI/CD与多环境配置' },
            objective: { fr: 'Automatiser compilation, tests et déploiements de préproduction.', en: 'Automate build, tests, and staging deployments.', zh: '自动化构建、测试与预发布部署流程。' },
            deliverable: { fr: 'Pipeline CI vert + environnement staging accessible.', en: 'Green CI pipeline and live staging URL.', zh: '通过的CI流水线与可访问预发布环境。' },
            steps: {
              fr: ['Configurer vérification de types et build sur chaque PR.', 'Séparer les environnements dev, staging et prod.', 'Activer journaux d’erreurs et sauvegardes automatiques.'],
              en: ['Enforce typecheck and build gates per PR.', 'Isolate dev, staging, and production configs.', 'Enable error tracking and automated backups.'],
              zh: ['为每次PR配置类型校验与构建门禁。', '隔离开发、预发布与生产环境配置。', '启用错误监控与自动备份策略。'],
            },
            constraints: {
              fr: ['Rollback rapide documenté (< 5 min).', 'Rotation périodique des clés d’accès.'],
              en: ['Documented fast rollback procedure (< 5 min).', 'Periodic API token rotation policy.'],
              zh: ['具备5分钟内快速回滚方案。', '定期轮换访问令牌与密钥。'],
            },
            weeks: [2, 3],
            resources: [
              { title: { fr: 'Checklist déploiement production', en: 'Production Readiness Checklist', zh: '生产上线就绪核查表' }, type: 'checklist', queryOrUrl: docUrl('web application production readiness checklist CI CD') },
            ],
            keywords: ['cicd', 'staging', 'backup', 'devops'],
          },
        ],
      },
      {
        name: { fr: 'Développement Produit', en: 'Feature Engineering', zh: '核心功能研发' },
        role: { fr: 'Back-end, front-end et intégrations tierces', en: 'Backend, frontend and external integrations', zh: '后端服务、前端界面与外部集成' },
        weight: 26,
        subSpheres: [
          {
            name: { fr: 'Services cœur & Logique métier', en: 'Core Backend & Business Logic', zh: '核心后端与业务逻辑' },
            objective: { fr: 'Implémenter les parcours critiques de manière fiable et testable.', en: 'Deliver core business endpoints with strict validation.', zh: '高可靠地实现核心业务接口与数据校验。' },
            deliverable: { fr: 'API fonctionnelle couverte par tests unitaires clés.', en: 'Working API endpoints with core unit tests.', zh: '完成单元测试覆盖的核心API。' },
            steps: {
              fr: ['Développer les cas d’usage prioritaires par sprint.', 'Valider toutes les entrées côté serveur.', 'Tester les cas limites et erreurs réseau.'],
              en: ['Ship highest-priority endpoints incrementally.', 'Validate every input strictly on the server.', 'Cover edge cases and timeout scenarios.'],
              zh: ['按迭代优先交付核心接口。', '在服务端严格校验全部输入参数。', '覆盖边界条件与超时容错处理。'],
            },
            constraints: {
              fr: ['Latence cible p95 sous 300 ms.', 'Transactions atomiques sur opérations critiques.'],
              en: ['Target p95 API latency under 300 ms.', 'Atomic transactions for state-changing flows.'],
              zh: ['目标p95接口延迟低于300毫秒。', '关键状态写入使用事务保障一致性。'],
            },
            weeks: [3, 7],
            resources: [
              { title: { fr: 'Bonnes pratiques API REST & erreurs', en: 'REST API Design Best Practices', zh: 'REST API 设计最佳实践' }, type: 'guide', queryOrUrl: docUrl('REST API validation error handling best practices') },
            ],
            keywords: ['backend', 'api', 'validation', 'sprint'],
          },
          {
            name: { fr: 'Interface utilisateur & Responsive', en: 'Frontend UI & Responsive UX', zh: '前端界面与响应式体验' },
            objective: { fr: 'Livrer une interface rapide, lisible sur bureau et mobile.', en: 'Deliver a crisp, responsive interface across viewports.', zh: '实现桌面端与移动端一致流畅的交互界面。' },
            deliverable: { fr: 'Écrans MVP branchés sur les vraies données API.', en: 'MVP screens wired to live backend endpoints.', zh: '联调真实后端接口的MVP界面。' },
            steps: {
              fr: ['Assembler composants réutilisables et thème cohérent.', 'Gérer chargement, états vides et retours d’action clairs.', 'Vérifier rendu mobile, tablette et desktop.'],
              en: ['Build reusable themed UI components.', 'Handle loading, empty, and error states cleanly.', 'Verify layout across mobile, tablet, and desktop.'],
              zh: ['封装可复用主题化组件库。', '完善加载、空态与错误反馈提示。', '验证手机、平板与桌面端适配。'],
            },
            constraints: {
              fr: ['Poids du bundle initial maîtrisé.', 'Navigation clavier complète sans piège de focus.'],
              en: ['Keep initial JS bundle size lean.', 'Ensure full keyboard navigation without focus traps.'],
              zh: ['控制首屏JS包体积。', '确保完整键盘导航体验。'],
            },
            weeks: [3, 7],
            resources: [
              { title: { fr: 'Core Web Vitals — Performance', en: 'Core Web Vitals Guide', zh: 'Core Web Vitals 性能指南' }, type: 'doc', queryOrUrl: 'https://web.dev/articles/vitals' },
            ],
            keywords: ['frontend', 'ui', 'responsive', 'vitals'],
          },
        ],
      },
      {
        name: { fr: 'QA, Sécurité & Lancement', en: 'QA, Security & Launch', zh: '测试安全与正式发布' },
        role: { fr: 'Tests bout-en-bout, audit sécurité et mise en ligne', en: 'E2E tests, security audit and release rollout', zh: '端到端测试、安全审计与上线发布' },
        weight: 20,
        subSpheres: [
          {
            name: { fr: 'Tests E2E & Recette utilisateur', en: 'E2E Tests & UAT', zh: '端到端测试与用户验收' },
            objective: { fr: 'Éliminer toute régression bloquante avant ouverture.', en: 'Eliminate blocking regressions before public rollout.', zh: '在对外发布前消除全部阻断性缺陷。' },
            deliverable: { fr: 'Suite E2E verte + compte-rendu de recette validé.', en: 'Passing E2E suite and signed UAT checklist.', zh: '通过的E2E测试套件与UAT验收单。' },
            steps: {
              fr: ['Couvrir inscription, parcours clé, sauvegarde et export.', 'Organiser une session beta avec utilisateurs réels.', 'Corriger les anomalies critiques et rejouer la suite.'],
              en: ['Automate onboarding, core flow, save, and export.', 'Run beta session with target users.', 'Fix critical bugs and rerun full regression.'],
              zh: ['自动化覆盖注册、主流程、保存与导出。', '组织目标用户开展内测体验。', '修复关键缺陷并全量回归测试。'],
            },
            constraints: {
              fr: ['Gel des nouvelles fonctionnalités 5 jours avant release.', 'Environnement de test proche de la production.'],
              en: ['Feature freeze 5 days prior to release.', 'Test environment mirrors production settings.'],
              zh: ['发布前5天冻结新增功能。', '测试环境尽量与生产环境一致。'],
            },
            weeks: [7, 9],
            resources: [
              { title: { fr: 'Documentation Playwright E2E', en: 'Playwright Testing Docs', zh: 'Playwright 测试文档' }, type: 'doc', queryOrUrl: 'https://playwright.dev/docs/intro' },
            ],
            keywords: ['qa', 'e2e', 'uat', 'beta'],
          },
          {
            name: { fr: 'Déploiement & Observation post-lancement', en: 'Release & Post-Launch Monitoring', zh: '灰度发布与线上监控' },
            objective: { fr: 'Mettre en production sans interruption et suivre la santé.', en: 'Ship smoothly with live telemetry and fast rollback.', zh: '平稳上线并持续跟踪核心健康指标。' },
            deliverable: { fr: 'Application en ligne + tableau de bord KPI & alertes.', en: 'Live production release with KPI & alert dashboard.', zh: '正式线上版本与KPI告警看板。' },
            steps: {
              fr: ['Déployer progressivement (canary / beta).', 'Surveiller taux d’erreur, latence et conversion.', 'Planifier le sprint correctif J+7 selon les retours.'],
              en: ['Roll out progressively with health checks.', 'Track error rate, latency, and activation metrics.', 'Plan a day-7 polish patch from live feedback.'],
              zh: ['执行灰度发布与健康检查。', '实时监测错误率、延迟与转化率。', '基于首周反馈安排J+7修复迭代。'],
            },
            constraints: {
              fr: ['Plan de communication incident prêt.', 'Vérification manuelle des backups réels.'],
              en: ['Incident response checklist ready.', 'Verified backup restoration drill completed.'],
              zh: ['备好故障应急响应流程。', '已完成一次真实备份恢复演练。'],
            },
            weeks: [8, 10],
            resources: [
              { title: { fr: 'Checklist mise en production SaaS', en: 'SaaS Launch Checklist', zh: 'SaaS 上线检查清单' }, type: 'checklist', queryOrUrl: docUrl('SaaS launch monitoring rollback checklist') },
            ],
            keywords: ['deploy', 'monitoring', 'release', 'kpi'],
          },
        ],
      },
    ],
    risks: [
      {
        label: { fr: 'Dérive de périmètre (scope creep) retardant le MVP', en: 'Scope creep delaying MVP release', zh: '需求蔓延导致MVP延期' },
        severity: 'high',
        mitigation: { fr: 'Tout ajout non critique passe en backlog v1.1.', en: 'Defer non-critical requests to v1.1 backlog.', zh: '非核心需求统一排入v1.1迭代池。' },
      },
      {
        label: { fr: 'Dette technique ou faille de sécurité sur une dépendance', en: 'Technical debt or dependency vulnerability', zh: '技术债或依赖库安全漏洞' },
        severity: 'medium',
        mitigation: { fr: 'Audit npm/dépendances et revue PR systématique.', en: 'Automated dependency audits and PR reviews.', zh: '启用依赖安全扫描与代码评审。' },
      },
    ],
    resources: [
      { role: { fr: 'Product Lead', en: 'Product Lead', zh: '产品负责人' }, allocation: { fr: '1 ETP', en: '1 FTE', zh: '1名全职' } },
      { role: { fr: 'Ingénieurs Full-Stack', en: 'Full-Stack Engineers', zh: '全栈工程师' }, allocation: { fr: '2 ETP', en: '2 FTE', zh: '2名全职' } },
      { role: { fr: 'Designer UX / UI', en: 'UX/UI Designer', zh: 'UX/UI 设计师' }, allocation: { fr: '0,5 ETP', en: '0.5 FTE', zh: '0.5名' } },
    ],
  },

  finance: {
    key: 'finance',
    templateFallback: 'business',
    label: { fr: 'Finance, Budget & Stratégie', en: 'Finance, Budget & Strategy', zh: '财务预算与战略规划' },
    summary: {
      fr: 'Modélisation financière rigoureuse : hypothèses revenus/coûts, compte de résultat prévisionnel, trésorerie, conformité et dossier décideurs.',
      en: 'Structured financial program covering assumptions, P&L forecasts, cashflow runway, audit controls, and executive reporting.',
      zh: '涵盖经营假设、利润表预测、现金流测算、合规内控与决策报告的结构化财务方案。',
    },
    poles: [
      {
        name: { fr: 'Données & Hypothèses', en: 'Inputs & Assumptions', zh: '基础数据与经营假设' },
        role: { fr: 'Collecte historique, prix et coûts unitaires', en: 'Historical actuals, pricing and unit economics', zh: '梳理历史账务、定价与单客经济模型' },
        weight: 22,
        subSpheres: [
          {
            name: { fr: 'Audit de base & Hypothèses clés', en: 'Baseline Audit & Drivers', zh: '基准核对与核心驱动因子' },
            objective: { fr: 'Fiabiliser soldes d’ouverture et moteurs de croissance.', en: 'Verify opening balances and key revenue/cost drivers.', zh: '核实期初余额与核心收支驱动因素。' },
            deliverable: { fr: 'Onglet Hypothèses documenté (base / optimiste / prudent).', en: 'Documented assumptions sheet (base/bull/bear).', zh: '三情景假设表（基准/乐观/谨慎）。' },
            steps: {
              fr: ['Rapprocher les données historiques bancaires et comptables.', 'Isoler coûts fixes, variables et saisonnalité.', 'Formaliser 3 scénarios chiffrés et sourcés.'],
              en: ['Reconcile bank statements against ledger.', 'Separate fixed, variable, and seasonal drivers.', 'Define 3 sourced forecast scenarios.'],
              zh: ['核对银行流水与总账数据。', '拆分固定成本、变动成本与季节性。', '制定3套有依据的预测情景。'],
            },
            constraints: {
              fr: ['Zéro hypothèse non justifiée par source ou benchmark.', 'Séparation nette HT / TTC et TVA.'],
              en: ['Source every assumption against data or benchmark.', 'Separate net/gross amounts and VAT strictly.'],
              zh: ['每项假设均须标注数据来源或行业对标。', '严格区分不含税/含税金额及增值税。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'Guide modélisation financière 3 états', en: '3-Statement Financial Model Guide', zh: '三表联动财务建模指南' }, type: 'guide', queryOrUrl: docUrl('three statement financial modeling best practices') },
            ],
            keywords: ['hypotheses', 'audit', 'tva', 'scenarios'],
          },
          {
            name: { fr: 'Structure de coûts & Prix', en: 'Unit Economics & Pricing', zh: '单位经济与定价分析' },
            objective: { fr: 'Calculer marge brute, point mort et sensibilité prix.', en: 'Quantify gross margin, break-even, and price elasticity.', zh: '测算毛利率、盈亏平衡点与价格敏感度。' },
            deliverable: { fr: 'Matrice de marge et tableau de sensibilité.', en: 'Margin bridge and sensitivity matrix.', zh: '毛利结构表与敏感性分析矩阵。' },
            steps: {
              fr: ['Ventiler les coûts directs par produit ou service.', 'Calculer le seuil de rentabilité en volume et valeur.', 'Tester l’impact d’une variation prix/coût de ±10 %.'],
              en: ['Allocate direct costs per product or service.', 'Compute break-even volume and revenue.', 'Stress-test ±10% price and cost swings.'],
              zh: ['按产品或服务分摊直接成本。', '测算盈亏平衡销量与营收。', '进行±10%价格与成本压力测试。'],
            },
            constraints: {
              fr: ['Inclure commissions, logistique et remises réelles.', 'Contrôler la cohérence avec les tarifs marché.'],
              en: ['Include fees, fulfillment, and typical discounts.', 'Benchmark against market pricing bands.'],
              zh: ['须计入佣金、履约及实际折扣。', '对标市场主流价格区间。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'Checklist calcul point mort & marge', en: 'Unit Economics Checklist', zh: '单位经济模型核查清单' }, type: 'checklist', queryOrUrl: docUrl('unit economics LTV CAC gross margin checklist') },
            ],
            keywords: ['marge', 'prix', 'point mort', 'couts'],
          },
        ],
      },
      {
        name: { fr: 'Projections & Trésorerie', en: 'Forecasts & Cashflow', zh: '预算预测与现金流' },
        role: { fr: 'Compte de résultat, bilan et plan de trésorerie', en: 'P&L, balance sheet and runway model', zh: '利润表、资产负债表与资金跑道' },
        weight: 28,
        subSpheres: [
          {
            name: { fr: 'Compte de résultat prévisionnel', en: '12–36M P&L Forecast', zh: '12-36个月利润表预测' },
            objective: { fr: 'Projeter chiffre d’affaires, EBITDA et résultat net.', en: 'Forecast revenue, EBITDA, and net income monthly.', zh: '按月预测营收、EBITDA与净利润。' },
            deliverable: { fr: 'P&L mensuel sur 12 à 36 mois vérifié.', en: 'Verified 12–36 month P&L workbook.', zh: '经核验的12至36个月月度利润表。' },
            steps: {
              fr: ['Construire la rampe revenus par canal.', 'Intégrer masse salariale et charges sociales.', 'Valider dotations aux amortissements et impôts.'],
              en: ['Build revenue ramp per channel.', 'Layer payroll and employer social charges.', 'Add depreciation, interest, and tax lines.'],
              zh: ['按渠道搭建营收爬坡曲线。', '加入薪酬总额与社保福利支出。', '完善折旧、利息与税费科目。'],
            },
            constraints: {
              fr: ['Équilibre strict actif/passif si bilan lié.', 'Hypothèses de recrutement alignées sur le cash.'],
              en: ['Balance sheet must strictly balance if linked.', 'Hiring plan aligned with cash runway.'],
              zh: ['若联动资产负债表须严格借贷平衡。', '招聘计划与现金跑道匹配。'],
            },
            weeks: [2, 4],
            resources: [
              { title: { fr: 'Normes IFRS / PCG présentation', en: 'IFRS / GAAP Financial Statements Guide', zh: 'IFRS/准则财务报表指南' }, type: 'standard', queryOrUrl: 'https://www.ifrs.org/' },
            ],
            keywords: ['pnl', 'ebitda', 'bilan', 'previsionnel'],
          },
          {
            name: { fr: 'Plan de trésorerie & Runway', en: 'Cashflow & Runway Plan', zh: '现金流与资金跑道' },
            objective: { fr: 'Anticiper tout creux de trésorerie et besoin de BFR.', en: 'Spot cash troughs and working-capital gaps early.', zh: '提前预警现金缺口与营运资金需求。' },
            deliverable: { fr: 'Courbe de trésorerie hebdomadaire/mensuelle + alertes.', en: 'Monthly cashflow curve with minimum runway trigger.', zh: '月度现金流曲线与安全警戒线。' },
            steps: {
              fr: ['Intégrer délais clients (DSO), fournisseurs (DPO) et TVA.', 'Identifier le mois de trésorerie le plus bas.', 'Définir le plan de financement ou réserve de liquidité.'],
              en: ['Apply DSO, DPO, and tax payment timings.', 'Identify peak funding trough month.', 'Define credit line or financing timeline.'],
              zh: ['纳入应收账期、应付账期与纳税节点。', '定位现金余额最低点月份。', '制定授信额度或融资时间表。'],
            },
            constraints: {
              fr: ['Ne jamais confondre résultat comptable et cash.', 'Seuil minimum de sécurité de 3 mois de charges fixes.'],
              en: ['Keep accrual profit distinct from cash timing.', 'Maintain at least 3 months fixed-cost cash buffer.'],
              zh: ['严禁混淆权责利润与现金收支。', '维持至少3个月固定支出的现金安全垫。'],
            },
            weeks: [3, 5],
            resources: [
              { title: { fr: 'Guide gestion du BFR & trésorerie', en: 'Working Capital & Runway Guide', zh: '营运资金与现金流管理指南' }, type: 'guide', queryOrUrl: docUrl('working capital cashflow runway management DSO DPO') },
            ],
            keywords: ['tresorerie', 'bfr', 'runway', 'dso'],
          },
        ],
      },
      {
        name: { fr: 'Contrôle & Reporting', en: 'Controls & Reporting', zh: '合规内控与决策报告' },
        role: { fr: 'Conformité fiscale, audit interne et synthèse direction', en: 'Tax compliance, controls and board pack', zh: '税务合规、内部审计与管理层汇报' },
        weight: 22,
        subSpheres: [
          {
            name: { fr: 'Checklist clôture & conformité', en: 'Close & Tax Compliance Check', zh: '结账与税务合规核查' },
            objective: { fr: 'Éviter erreurs déclaratives, pénalités et écarts d’audit.', en: 'Prevent filing errors, penalties, and audit gaps.', zh: '防范申报差错、滞纳罚金与审计瑕疵。' },
            deliverable: { fr: 'Dossier de clôture complet avec pièces justificatives.', en: 'Reconciled close package with supporting evidence.', zh: '含凭证附件的完整结账底稿。' },
            steps: {
              fr: ['Vérifier justificatifs pour toutes écritures significatives.', 'Contrôler déclarations TVA, paie et charges.', 'Archiver un snapshot horodaté et signé.'],
              en: ['Tie out receipts for every material entry.', 'Verify VAT, payroll, and corporate tax filings.', 'Archive a timestamped signed snapshot.'],
              zh: ['核验大额会计分录的原始凭证。', '复核增值税、个税及薪酬申报数据。', '归档带时间戳的签署版底稿。'],
            },
            constraints: {
              fr: ['Respect impératif des échéances fiscales légales.', 'Conservation réglementaire des pièces (10 ans en France).'],
              en: ['Strict statutory filing deadlines.', 'Mandatory statutory record retention period.'],
              zh: ['严守法定税务申报截止日期。', '按法规年限保存会计凭证。'],
            },
            weeks: [4, 6],
            resources: [
              { title: { fr: 'Checklist clôture comptable mensuelle', en: 'Monthly Financial Close Checklist', zh: '月度财务关账核查清单' }, type: 'checklist', queryOrUrl: docUrl('monthly financial close checklist reconciliation audit') },
            ],
            keywords: ['cloture', 'fiscal', 'conformite', 'audit'],
          },
          {
            name: { fr: 'Note de synthèse & Décision', en: 'Executive Board Pack', zh: '管理层决策简报' },
            objective: { fr: 'Présenter KPI, risques et arbitrages en 5 minutes.', en: 'Communicate KPIs, risks, and decisions clearly.', zh: '在5分钟内清晰呈现关键指标、风险与决策项。' },
            deliverable: { fr: 'Support de présentation comité + plan d’action.', en: 'Board summary deck with action tracker.', zh: '决策层演示简报与行动项清单。' },
            steps: {
              fr: ['Résumer écarts budget vs réel et causes racines.', 'Mettre en avant 3 risques majeurs et mitigations.', 'Lister les décisions demandées avec dates cibles.'],
              en: ['Summarize budget-vs-actual variance drivers.', 'Highlight top 3 risks and mitigations.', 'List required decisions with target dates.'],
              zh: ['归纳预算与实际偏差的核心原因。', '列出前三大风险及应对举措。', '明确需审批事项与时间节点。'],
            },
            constraints: {
              fr: ['Maximum 1 message clé par visuel.', 'Traçabilité entre graphiques et onglets sources.'],
              en: ['One core takeaway per chart.', 'Full formula traceability to source tabs.'],
              zh: ['每张图表聚焦一个核心结论。', '图表数据可追溯至源工作表。'],
            },
            weeks: [5, 6],
            resources: [
              { title: { fr: 'Modèle reporting exécutif KPI', en: 'Executive Financial Reporting Guide', zh: '管理层财务报告设计指南' }, type: 'doc', queryOrUrl: docUrl('executive board pack financial reporting KPI template') },
            ],
            keywords: ['board', 'kpi', 'synthese', 'decision'],
          },
        ],
      },
    ],
    risks: [
      {
        label: { fr: 'Hypothèses de revenus trop optimistes', en: 'Overly optimistic revenue assumptions', zh: '营收增长假设过于乐观' },
        severity: 'high',
        mitigation: { fr: 'Piloter l’engagement des dépenses sur le scénario prudent.', en: 'Anchor fixed spending to the conservative case.', zh: '固定开支审批以谨慎情景为准。' },
      },
      {
        label: { fr: 'Écart de trésorerie dû aux délais de paiement', en: 'Cash gap from delayed collections', zh: '回款账期拉长导致资金缺口' },
        severity: 'medium',
        mitigation: { fr: 'Relances automatiques et acomptes à la commande.', en: 'Upfront deposits and automated invoice reminders.', zh: '推行预收定金与自动催收机制。' },
      },
    ],
    resources: [
      { role: { fr: 'Responsable Finance / DAF', en: 'Finance Lead / CFO', zh: '财务负责人' }, allocation: { fr: '1 ETP', en: '1 FTE', zh: '1名全职' } },
      { role: { fr: 'Contrôleur / Analyste', en: 'Financial Analyst', zh: '财务分析师' }, allocation: { fr: '1 ETP', en: '1 FTE', zh: '1名全职' } },
    ],
  },

  research: {
    key: 'research',
    templateFallback: 'research',
    label: { fr: 'Recherche, Mémoire & Étude', en: 'Research, Thesis & Study', zh: '学术研究与论文课题' },
    summary: {
      fr: 'Démarche scientifique structurée : problématique, revue de littérature, méthodologie & données, résultats, rédaction et soutenance.',
      en: 'Structured research pipeline covering research question, literature review, methodology and data, analysis, writing, and defense.',
      zh: '涵盖选题界定、文献综述、方法与数据、实证分析、论文撰写与答辩准备的完整科研流程。',
    },
    poles: [
      {
        name: { fr: 'Problématique & Revue', en: 'Scope & Literature Review', zh: '选题界定与文献综述' },
        role: { fr: 'Question centrale, corpus et état de l’art', en: 'Core question, corpus and state of the art', zh: '聚焦研究问题、检索核心文献与评述' },
        weight: 22,
        subSpheres: [
          {
            name: { fr: 'Question & Hypothèses', en: 'Research Question & Hypotheses', zh: '研究问题与核心假设' },
            objective: { fr: 'Formuler une question falsifiable, précise et originale.', en: 'Define a testable, scoped, and original research question.', zh: '提出可检验、边界清晰且具新意的研究问题。' },
            deliverable: { fr: 'Fiche de cadrage validée par le directeur / pair.', en: 'Approved one-page research proposal.', zh: '经导师确认的开题简表。' },
            steps: {
              fr: ['Définir le phénomène étudié et son périmètre temporel.', 'Rédiger 2 à 3 hypothèses testables empiriquement.', 'Associer chaque hypothèse à une métrique mesurable.'],
              en: ['Bound the phenomenon and time horizon.', 'Draft 2–3 empirically testable hypotheses.', 'Pair each hypothesis with a measurable indicator.'],
              zh: ['界定研究对象与时间跨度。', '拟定2至3条可检验的假设。', '为每条假设匹配可量化指标。'],
            },
            constraints: {
              fr: ['Vérifier la disponibilité réelle des données avant de figer.', 'Éviter un sujet trop large pour le délai imparti.'],
              en: ['Confirm real data access before locking the topic.', 'Keep scope realistic for the submission deadline.'],
              zh: ['定题前确认所需数据真实可得。', '控制选题范围以匹配截稿时间。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'Guide structuration question de recherche', en: 'Research Question Formulation Guide', zh: '研究问题凝练指南' }, type: 'guide', queryOrUrl: docUrl('how to formulate testable research question thesis') },
            ],
            keywords: ['problematique', 'hypotheses', 'cadrage', 'these'],
          },
          {
            name: { fr: 'Revue de littérature structurée', en: 'Systematic Literature Review', zh: '系统性文献综述' },
            objective: { fr: 'Situer le travail dans les débats scientifiques récents.', en: 'Position the study within current peer-reviewed work.', zh: '将本研究准确嵌入近期同行评审脉络。' },
            deliverable: { fr: 'Tableau de synthèse bibliographique (15–30 sources).', en: 'Synthesis matrix covering 15–30 peer-reviewed sources.', zh: '15至30篇核心文献的对比综述矩阵。' },
            steps: {
              fr: ['Requêter bases académiques avec mots-clés booléens.', 'Classer les articles par méthode, échantillon et conclusion.', 'Identifier clairement le manque (research gap) comblé.'],
              en: ['Query scholarly databases using Boolean terms.', 'Log method, sample, and findings per paper.', 'Highlight the exact research gap addressed.'],
              zh: ['使用布尔检索式查询权威数据库。', '按方法、样本与结论建立文献矩阵。', '明确指出本研究填补的空白。'],
            },
            constraints: {
              fr: ['Privilégier revues à comité de lecture récentes.', 'Format de citation uniforme (APA / IEEE / Chicago).'],
              en: ['Prioritize recent peer-reviewed journals.', 'Keep citation style strictly consistent.'],
              zh: ['优先引用近5年同行评审期刊。', '全文统一参考文献格式。'],
            },
            weeks: [2, 4],
            resources: [
              { title: { fr: 'CrossRef — Vérification DOI', en: 'CrossRef DOI Verification', zh: 'CrossRef DOI 文献核验' }, type: 'doc', queryOrUrl: 'https://www.crossref.org/' },
            ],
            keywords: ['litterature', 'doi', 'sources', 'apa'],
          },
        ],
      },
      {
        name: { fr: 'Méthodologie & Données', en: 'Methodology & Dataset', zh: '研究方法与数据处理' },
        role: { fr: 'Collecte, nettoyage, protocole et reproductibilité', en: 'Data collection, cleaning and reproducible pipeline', zh: '采集清洗、实验协议与可复现流程' },
        weight: 26,
        subSpheres: [
          {
            name: { fr: 'Protocole & Collecte de données', en: 'Protocol & Data Collection', zh: '实验协议与数据采集' },
            objective: { fr: 'Réunir un jeu de données fiable, documenté et éthique.', en: 'Assemble a clean, documented, ethically sourced dataset.', zh: '构建可靠、合规且元数据完整的数据集。' },
            deliverable: { fr: 'Dataset brut archivé + dictionnaire des variables.', en: 'Archived raw dataset plus variable codebook.', zh: '原始数据归档包与变量字典。' },
            steps: {
              fr: ['Documenter les sources, licences et éventuels biais.', 'Nettoyer valeurs manquantes et doublons sans altérer le brut.', 'Générer les statistiques descriptives de contrôle.'],
              en: ['Record provenance, licensing, and sampling bias.', 'Clean missing values while preserving raw copy.', 'Produce baseline descriptive statistics.'],
              zh: ['记录数据来源、授权协议与抽样偏差。', '保留原始副本前提下清洗缺失与异常值。', '输出基础描述性统计核对表。'],
            },
            constraints: {
              fr: ['Anonymisation de toute donnée personnelle.', 'Scripts de préparation entièrement reproductibles.'],
              en: ['Anonymize any personally identifiable records.', 'Script every transformation for reproducibility.'],
              zh: ['对涉及个人隐私数据严格脱敏。', '全部清洗步骤须通过脚本复现。'],
            },
            weeks: [3, 6],
            resources: [
              { title: { fr: 'Principes FAIR pour données scientifiques', en: 'FAIR Data Principles', zh: 'FAIR 科研数据管理原则' }, type: 'standard', queryOrUrl: 'https://www.go-fair.org/fair-principles/' },
            ],
            keywords: ['dataset', 'fair', 'nettoyage', 'protocole'],
          },
          {
            name: { fr: 'Modélisation & Tests robustesse', en: 'Analysis & Robustness Checks', zh: '建模分析与稳健性检验' },
            objective: { fr: 'Valider ou réfuter rigoureusement chaque hypothèse.', en: 'Rigorously test hypotheses and run sensitivity checks.', zh: '严谨检验各项假设并开展敏感性复核。' },
            deliverable: { fr: 'Tableaux de résultats, graphiques et code source.', en: 'Result tables, figures, and reproducible analysis scripts.', zh: '实证结果图表与可复现分析代码。' },
            steps: {
              fr: ['Estimer le modèle principal avec diagnostics requis.', 'Vérifier colinéarité, stationnarité ou biais de sélection.', 'Conduire au moins 2 tests de robustesse alternatifs.'],
              en: ['Run primary model with diagnostic checks.', 'Check assumptions (stationarity, variance, bias).', 'Execute at least 2 alternative robustness checks.'],
              zh: ['运行主模型并输出诊断检验。', '排查多重共线性、平稳性与选择偏差。', '补充至少2组稳健性替代检验。'],
            },
            constraints: {
              fr: ['Ne pas sur-interpréter une corrélation comme causalité.', 'Conserver graine aléatoire (seed) fixée.'],
              en: ['Avoid claiming causality from pure correlation.', 'Fix random seeds for exact replication.'],
              zh: ['避免将相关关系过度解读为因果关系。', '固定随机种子以保证结果可复现。'],
            },
            weeks: [5, 8],
            resources: [
              { title: { fr: 'Checklist reproductibilité statistique', en: 'Statistical Reproducibility Checklist', zh: '统计分析可复现核查表' }, type: 'checklist', queryOrUrl: docUrl('statistical analysis reproducibility robustness checklist') },
            ],
            keywords: ['modele', 'robustesse', 'statistique', 'seed'],
          },
        ],
      },
      {
        name: { fr: 'Rédaction & Soutenance', en: 'Writing & Defense', zh: '论文撰写与答辩' },
        role: { fr: 'Manuscrit final, relecture et présentation orale', en: 'Final manuscript, peer review and oral defense', zh: '正文打磨、审校排版与口头答辩' },
        weight: 22,
        subSpheres: [
          {
            name: { fr: 'Rédaction complète & Relecture', en: 'Full Draft & Revision', zh: '初稿撰写与多轮审校' },
            objective: { fr: 'Produire un texte clair, argumenté et conforme aux normes.', en: 'Deliver a clear, structured, publication-ready manuscript.', zh: '输出逻辑严密、格式规范的定稿文本。' },
            deliverable: { fr: 'Manuscrit PDF final + bibliographie vérifiée.', en: 'Final PDF manuscript with verified references.', zh: '最终版PDF正文及核验无误的参考文献。' },
            steps: {
              fr: ['Rédiger d’abord résultats et méthode, puis introduction/conclusion.', 'Contrôler chaque citation, numéro de figure et équation.', 'Effectuer une relecture externe sur la clarté logique.'],
              en: ['Draft methods/results first, then intro/conclusion.', 'Verify every citation, table, and equation cross-ref.', 'Run an external clarity and proofreading pass.'],
              zh: ['先写方法与结果，再凝练引言与结论。', '逐条核对引用、图表编号与公式符号。', '完成外部通读校对与逻辑润色。'],
            },
            constraints: {
              fr: ['Respect strict du nombre de pages et du gabarit imposé.', 'Vérification anti-plagiat et transparence sources.'],
              en: ['Match page limit and required formatting template.', 'Verify originality and source attribution.'],
              zh: ['严格遵守页数限制与排版模板。', '完成查重核验与规范署名引用。'],
            },
            weeks: [7, 10],
            resources: [
              { title: { fr: 'Checklist qualité avant dépôt de mémoire', en: 'Pre-Submission Thesis Checklist', zh: '提交前论文质量审查表' }, type: 'checklist', queryOrUrl: docUrl('thesis dissertation pre-submission formatting checklist') },
            ],
            keywords: ['redaction', 'manuscrit', 'relecture', 'citation'],
          },
          {
            name: { fr: 'Diaporama & Préparation soutenance', en: 'Defense Deck & Q&A Prep', zh: '答辩PPT与问答演练' },
            objective: { fr: 'Défendre méthode, résultats et limites avec assurance.', en: 'Present findings and defend limitations clearly.', zh: '清晰阐述研究成果并沉着回应评审提问。' },
            deliverable: { fr: 'Support de soutenance + fiche réponses aux objections.', en: 'Timed slide deck and Q&A defense sheet.', zh: '计时答辩演示稿与高频质疑应答单。' },
            steps: {
              fr: ['Synthétiser problématique, apport clé et limites en 12–15 vues.', 'Préparer des réponses courtes aux 10 objections probables.', 'Répéter à voix haute avec chronomètre.'],
              en: ['Distill problem, contribution, and limits into 12–15 slides.', 'Draft concise answers to 10 likely panel questions.', 'Rehearse aloud against strict time limit.'],
              zh: ['用12至15页凝练问题、贡献与研究局限。', '针对10个潜在尖锐问题拟定简明答复。', '按正式时长进行计时演练。'],
            },
            constraints: {
              fr: ['Export de secours PDF en plus du support principal.', 'Temps de parole strictement respecté.'],
              en: ['Keep backup PDF export for presentation day.', 'Strictly adhere to allotted speaking time.'],
              zh: ['同时准备PDF备份防止放映格式错乱。', '严控发言时长避免超时扣分。'],
            },
            weeks: [10, 11],
            resources: [
              { title: { fr: 'Guide soutenance académique', en: 'Academic Defense Presentation Guide', zh: '学术答辩演讲结构指南' }, type: 'guide', queryOrUrl: docUrl('thesis oral defense slide deck Q&A guide') },
            ],
            keywords: ['soutenance', 'slides', 'jury', 'qa'],
          },
        ],
      },
    ],
    risks: [
      {
        label: { fr: 'Données indisponibles ou biaisées tardivement', en: 'Late data unavailability or bias', zh: '后期发现数据缺失或存在偏差' },
        severity: 'high',
        mitigation: { fr: 'Sécuriser un jeu de données de secours dès la semaine 2.', en: 'Keep a verified backup dataset identified by week 2.', zh: '第2周即锁定备用公开数据集。' },
      },
      {
        label: { fr: 'Temps insuffisant pour la relecture finale', en: 'Compressed final revision window', zh: '定稿校对时间被严重压缩' },
        severity: 'medium',
        mitigation: { fr: 'Planifier une version v0.9 complète 10 jours avant échéance.', en: 'Freeze a complete v0.9 draft 10 days before deadline.', zh: '截稿前10天完成完整v0.9版本。' },
      },
    ],
    resources: [
      { role: { fr: 'Chercheur / Auteur principal', en: 'Lead Researcher / Author', zh: '主研人员 / 作者' }, allocation: { fr: '100 %', en: '100%', zh: '100%' } },
      { role: { fr: 'Encadrant / Relecteur', en: 'Advisor / Reviewer', zh: '导师 / 审稿人' }, allocation: { fr: 'Revue hebdo', en: 'Weekly review', zh: '每周评审' } },
    ],
  },

  event: {
    key: 'event',
    templateFallback: 'business',
    label: { fr: 'Événement & Organisation', en: 'Event & Production', zh: '活动策划与执行' },
    summary: {
      fr: 'Pilotage opérationnel d’événement : concept & budget, lieu & logistique, programmation, billetterie/communication et exploitation jour J.',
      en: 'End-to-end event production covering concept, venue and logistics, programming, promotion/ticketing, and show-day operations.',
      zh: '涵盖策划预算、场地物流、议程嘉宾、宣传票务与现场执行复盘的全流程活动方案。',
    },
    poles: [
      {
        name: { fr: 'Concept, Date & Budget', en: 'Concept, Date & Budget', zh: '主题定档与预算控制' },
        role: { fr: 'Format, jauge, équilibre financier et sponsors', en: 'Format, capacity, budget balance and sponsors', zh: '确定形式、规模、收支平衡与赞助方案' },
        weight: 22,
        subSpheres: [
          {
            name: { fr: 'Budget prévisionnel & Billetterie', en: 'Event Budget & Ticketing Model', zh: '活动预算与票务模型' },
            objective: { fr: 'Équilibrer recettes et coûts pour un point mort clair.', en: 'Balance expenses and revenues around a realistic break-even.', zh: '建立清晰可行的收支与保本模型。' },
            deliverable: { fr: 'Budget détaillé + grille tarifaire / sponsoring.', en: 'Line-item budget plus ticket and sponsor tiers.', zh: '分项预算表及票价赞助方案。' },
            steps: {
              fr: ['Chiffrer lieu, technique, sécurité, traiteur et com.', 'Fixer les paliers billets et le seuil minimum d’inscrits.', 'Prévoir une réserve imprévus de 10 %.'],
              en: ['Price venue, AV, security, catering, and marketing.', 'Set ticket tiers and minimum attendance break-even.', 'Reserve a 10% contingency line.'],
              zh: ['核算场地、舞美、安保、餐饮与宣发费用。', '设计阶梯票价与保本人数门槛。', '预留10%应急机动预算。'],
            },
            constraints: {
              fr: ['Conditions d’annulation et assurance RC organisateur.', 'Paiements échelonnés selon flux d’inscriptions.'],
              en: ['Cancellation clauses and liability insurance.', 'Milestone deposits aligned with cashflow.'],
              zh: ['明确取消退改条款与主办方责任险。', '供应商付款节奏与票款回笼匹配。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'Checklist budget événementiel', en: 'Event Budget Planning Checklist', zh: '活动预算规划核查表' }, type: 'checklist', queryOrUrl: docUrl('event production budget breakdown checklist template') },
            ],
            keywords: ['budget', 'billetterie', 'sponsors', 'jauge'],
          },
        ],
      },
      {
        name: { fr: 'Lieu, Logistique & Sécurité', en: 'Venue, Logistics & Safety', zh: '场地物流与安全保障' },
        role: { fr: 'Contrasts salle, technique audio/vidéo, flux et secours', en: 'Venue contract, AV tech, crowd flow and safety', zh: '场地签约、音视频设备、动线与应急保障' },
        weight: 28,
        subSpheres: [
          {
            name: { fr: 'Sélection lieu & Contrats', en: 'Venue & Vendor Contracts', zh: '场地遴选与供应商签约' },
            objective: { fr: 'Sécuriser espace conforme ERP/PMR et prestataires fiables.', en: 'Lock accessible venue and vetted production vendors.', zh: '落实无障碍合规场地与核心供应商。' },
            deliverable: { fr: 'Contrats signés, plan de salle et rétroplanning montage.', en: 'Signed contracts, floorplan, and load-in schedule.', zh: '签署合同、平面图与搭建进度表。' },
            steps: {
              fr: ['Visiter et contrôler acoustique, électricité et accès PMR.', 'Valider plan de flux entrée/sortie et zones secours.', 'Signer devis détaillés avec créneaux montage/démontage.'],
              en: ['Inspect acoustics, power load, and accessibility.', 'Approve crowd-flow floorplan and emergency exits.', 'Lock quotes with load-in and strike windows.'],
              zh: ['实地踏勘声学、供电负荷与无障碍通道。', '确认人流动线图与消防逃生出口。', '明确搭台与撤场时段并签约。'],
            },
            constraints: {
              fr: ['Conformité réglementaire incendie et capacité légale.', 'Respect strict des horaires de bruit/fermeture.'],
              en: ['Fire code compliance and legal room capacity.', 'Strict noise curfew and load-out deadlines.'],
              zh: ['符合消防审批与核定承载人数。', '严守噪音管控与闭馆清场时限。'],
            },
            weeks: [2, 5],
            resources: [
              { title: { fr: 'Checklist sécurité lieu & ERP', en: 'Event Venue Safety Checklist', zh: '活动场地安全合规核查表' }, type: 'checklist', queryOrUrl: docUrl('event venue safety crowd management checklist') },
            ],
            keywords: ['lieu', 'erp', 'pmr', 'technique'],
          },
          {
            name: { fr: 'Conducteur jour J & Équipe', en: 'Run-of-Show & Crew Plan', zh: '当天流程单与岗位分工' },
            objective: { fr: 'Coordonner chaque minute entre scène, accueil et sécurité.', en: 'Orchestrate every cue across stage, check-in, and crew.', zh: '精准统筹舞台、签到与安保的每分钟衔接。' },
            deliverable: { fr: 'Conducteur minute-par-minute + feuille de contacts.', en: 'Minute-by-minute run-of-show and crew contact sheet.', zh: '分钟级执行流程表(Run-of-Show)与通讯录。' },
            steps: {
              fr: ['Planifier tests son/vidéo et répétition générale.', 'Affecter un responsable par zone avec canal radio.', 'Prévoir un plan B en cas de météo ou retard intervenant.'],
              en: ['Schedule AV checks and full dress rehearsal.', 'Assign zone leads with radio channels.', 'Document contingencies for weather or late speakers.'],
              zh: ['安排音视频联调与全流程彩排。', '按区域明确负责人及对讲频道。', '制定恶劣天气或嘉宾延误应急预案。'],
            },
            constraints: {
              fr: ['Briefing sécurité obligatoire avant ouverture des portes.', 'Numéros d’urgence et trousse de secours sur site.'],
              en: ['Mandatory crew safety briefing pre-doors.', 'First-aid kit and emergency numbers posted onsite.'],
              zh: ['开门前必须完成全员安全交底。', '现场常备急救箱与应急联络表。'],
            },
            weeks: [6, 8],
            resources: [
              { title: { fr: 'Modèle Run-of-Show opérationnel', en: 'Event Run-of-Show Template', zh: '活动Run-of-Show流程模板' }, type: 'guide', queryOrUrl: docUrl('event run of show production schedule guide') },
            ],
            keywords: ['conducteur', 'jourj', 'radio', 'planb'],
          },
        ],
      },
      {
        name: { fr: 'Communication & Bilan', en: 'Promotion & Debrief', zh: '宣发推广与复盘结算' },
        role: { fr: 'Acquisition participants, presse et retour post-événement', en: 'Audience outreach, press and post-event debrief', zh: '观众招募、媒体传播与会后复盘' },
        weight: 20,
        subSpheres: [
          {
            name: { fr: 'Campagne lancement & rappels', en: 'Launch Campaign & Reminders', zh: '宣发节奏与行前提醒' },
            objective: { fr: 'Atteindre le taux de remplissage cible à temps.', en: 'Hit target registration and attendance show-up rate.', zh: '如期达成目标报名量与到场率。' },
            deliverable: { fr: 'Calendrier éditorial + emails J-7 / J-1.', en: 'Content calendar plus J-7 / J-1 attendee emails.', zh: '宣发排期表及行前提醒模板。' },
            steps: {
              fr: ['Ouvrir la page d’inscription avec infos pratiques claires.', 'Activer relais partenaires, intervenants et presse.', 'Envoyer billet QR et plan d’accès à J-1.'],
              en: ['Publish registration page with clear logistics.', 'Equip speakers and partners with shareable assets.', 'Send QR tickets and venue guide 24h prior.'],
              zh: ['上线含清晰交通指引的报名页面。', '联动嘉宾与合作伙伴分发传播素材。', '提前24小时推送二维码与入场须知。'],
            },
            constraints: {
              fr: ['Respect du consentement pour listes de diffusion.', 'Cohérence visuelle sur tous les supports.'],
              en: ['Respect opt-in rules for mailing lists.', 'Consistent branding across all touchpoints.'],
              zh: ['邮件与短信触达须符合用户授权规范。', '全渠道保持统一视觉识别。'],
            },
            weeks: [3, 8],
            resources: [
              { title: { fr: 'Guide rétroplanning com événement', en: 'Event Marketing Timeline Guide', zh: '活动宣发时间轴指南' }, type: 'guide', queryOrUrl: docUrl('event promotion timeline email reminder checklist') },
            ],
            keywords: ['communication', 'inscriptions', 'qr', 'rappel'],
          },
          {
            name: { fr: 'Bilan financier & Satisfaction', en: 'Post-Event Debrief & ROI', zh: '会后复盘与满意度评估' },
            objective: { fr: 'Clôturer comptes et capitaliser sur les retours.', en: 'Reconcile final costs and capture participant feedback.', zh: '完成账务结算并沉淀复盘经验。' },
            deliverable: { fr: 'Rapport ROI, enquête satisfaction et factures soldées.', en: 'ROI report, survey insights, and closed invoices.', zh: 'ROI复盘报告、问卷统计与结案账单。' },
            steps: {
              fr: ['Envoyer l’enquête rapide dans les 24h après l’événement.', 'Rapprocher budget prévu vs dépenses réelles.', 'Archiver photos, leçons apprises et contacts clés.'],
              en: ['Send a 2-minute survey within 24 hours.', 'Reconcile budgeted vs actual invoices.', 'Archive assets, lessons learned, and vendor ratings.'],
              zh: ['活动结束24小时内推送简短满意度问卷。', '核对预算与实际结算发票差异。', '归档影像资料、复盘要点与供应商评分。'],
            },
            constraints: {
              fr: ['Clôture factures fournisseurs sous 30 jours.', 'Droit à l’image vérifié avant rediffusion.'],
              en: ['Close vendor invoices within 30 days.', 'Verify photo/video consent before publishing.'],
              zh: ['30天内完成供应商尾款核销。', '对外发布影像前确认肖像授权。'],
            },
            weeks: [9, 10],
            resources: [
              { title: { fr: 'Modèle bilan post-événement', en: 'Post-Event Debrief Template', zh: '会后复盘报告模板' }, type: 'doc', queryOrUrl: docUrl('post event debrief ROI survey template') },
            ],
            keywords: ['bilan', 'roi', 'enquete', 'factures'],
          },
        ],
      },
    ],
    risks: [
      {
        label: { fr: 'Sous-remplissage ou désistement intervenant clé', en: 'Low turnout or keynote cancellation', zh: '到场率不足或核心嘉宾取消' },
        severity: 'high',
        mitigation: { fr: 'Prévoir intervenant backup et relances ciblées à J-14.', en: 'Keep backup speaker and boost outreach at T-14.', zh: '准备替补嘉宾并在前14天加强定向邀约。' },
      },
      {
        label: { fr: 'Panne audio/vidéo ou retard logistique', en: 'AV outage or late vendor delivery', zh: '现场音视频故障或搭建延期' },
        severity: 'medium',
        mitigation: { fr: 'Tests complets la veille et matériel de secours sur place.', en: 'Full rehearsal prior day plus spare cables/mics.', zh: '提前一天全量联调并备足冗余器材。' },
      },
    ],
    resources: [
      { role: { fr: 'Chef de projet événementiel', en: 'Event Producer', zh: '活动总策划' }, allocation: { fr: '100 %', en: '100%', zh: '100%' } },
      { role: { fr: 'Régie technique & sécurité', en: 'Technical & Safety Crew', zh: '技术舞美与安保团队' }, allocation: { fr: 'Montage + Jour J', en: 'Load-in + Show', zh: '搭建与当天' } },
    ],
  },

  general: {
    key: 'general',
    templateFallback: 'custom',
    label: { fr: 'Système Universel de Projet', en: 'Universal Project System', zh: '通用项目执行体系' },
    summary: {
      fr: 'Architecture universelle en phases actionnables : cadrage, conception, exécution, validation qualité, déploiement et suivi.',
      en: 'Universal phased project system covering framing, design, execution, quality validation, launch, and continuous review.',
      zh: '涵盖目标界定、方案设计、执行推进、质量验证、发布交付与复盘优化的通用项目体系。',
    },
    poles: [
      {
        name: { fr: 'Cadrage & Objectifs', en: 'Framing & Objectives', zh: '目标界定与范围规划' },
        role: { fr: 'Définir vision, périmètre, parties prenantes et budget', en: 'Define vision, scope, stakeholders and budget', zh: '明确愿景、范围、干系人与预算边界' },
        weight: 22,
        subSpheres: [
          {
            name: { fr: 'Charte projet & KPI de succès', en: 'Project Charter & KPIs', zh: '项目章程与成功指标' },
            objective: { fr: 'Aligner clairement l’objectif mesurable et les exclusions.', en: 'Align on measurable goals and explicit non-goals.', zh: '明确可衡量目标与非目标边界。' },
            deliverable: { fr: 'Charte projet d’une page validée.', en: 'Approved one-page project charter.', zh: '签署版一页纸项目章程。' },
            steps: {
              fr: ['Rédiger le résultat attendu en une phrase mesurable.', 'Lister contraintes de temps, budget et ressources.', 'Valider les jalons de décision clés.'],
              en: ['Write the target outcome as one measurable sentence.', 'Capture time, budget, and resource constraints.', 'Confirm key go/no-go review gates.'],
              zh: ['用一句话定量描述预期成果。', '梳理时间、预算与资源约束。', '确认关键评审节点。'],
            },
            constraints: {
              fr: ['Ne pas démarrer l’exécution sans critère de réussite clair.', 'Identifier un décideur unique par arbitrage.'],
              en: ['Do not start build without clear success metrics.', 'Assign one owner per major decision.'],
              zh: ['未明确验收指标前不盲目开工。', '每项决策明确唯一负责人。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'Modèle charte projet structurée', en: 'Project Charter Template Guide', zh: '项目章程编写指南' }, type: 'doc', queryOrUrl: docUrl('project charter scope KPI milestones guide') },
            ],
            keywords: ['charte', 'kpi', 'perimetre', 'objectifs'],
          },
          {
            name: { fr: 'Contraintes & Risques initiaux', en: 'Constraints & Initial Risks', zh: '约束条件与初期风险' },
            objective: { fr: 'Anticiper dépendances critiques et blocages potentiels.', en: 'Identify critical dependencies and blockers early.', zh: '提前识别关键依赖与潜在瓶颈。' },
            deliverable: { fr: 'Registre des risques avec actions de mitigation.', en: 'Risk register with owners and mitigations.', zh: '含责任人与预案的风险登记册。' },
            steps: {
              fr: ['Recenser risques techniques, légaux, humains et financiers.', 'Estimer gravité et probabilité pour chaque risque.', 'Associer une action préventive immédiate au top 3.'],
              en: ['List technical, legal, team, and budget risks.', 'Score impact and likelihood per item.', 'Assign immediate mitigation to the top 3.'],
              zh: ['盘点技术、法规、人员与预算风险。', '评估每项风险的影响与概率。', '为前三项制定即时缓释措施。'],
            },
            constraints: {
              fr: ['Revoir le registre à chaque jalon majeur.', 'Escalade rapide dès qu’un délai critique dérive.'],
              en: ['Review risk register at every major gate.', 'Escalate immediately when critical path slips.'],
              zh: ['每个关键节点更新风险登记册。', '关键路径偏移时立即升级通报。'],
            },
            weeks: [1, 2],
            resources: [
              { title: { fr: 'Checklist analyse de risques projet', en: 'Project Risk Register Checklist', zh: '项目风险清单模板' }, type: 'checklist', queryOrUrl: docUrl('project risk register mitigation checklist') },
            ],
            keywords: ['risques', 'dependances', 'mitigation', 'legal'],
          },
        ],
      },
      {
        name: { fr: 'Conception & Planification', en: 'Design & Planning', zh: '方案设计与排期' },
        role: { fr: 'Architecture de solution, lots et calendrier critique', en: 'Solution blueprint, workstreams and critical path', zh: '方案蓝图、任务拆解与关键路径' },
        weight: 26,
        subSpheres: [
          {
            name: { fr: 'Découpage WBS & Jalons', en: 'WBS Breakdown & Milestones', zh: 'WBS任务分解与里程碑' },
            objective: { fr: 'Transformer l’objectif global en tâches vérifiables.', en: 'Break overall goal into concrete, verifiable deliverables.', zh: '将整体目标拆解为可验收的具体任务。' },
            deliverable: { fr: 'Plan détaillé avec dépendances et dates cibles.', en: 'Detailed schedule with dependencies and dates.', zh: '含依赖关系与目标日期的进度计划。' },
            steps: {
              fr: ['Regrouper les activités par grands livrables.', 'Identifier la séquence critique sans marge.', 'Estimer durées réalistes avec marge tampon.'],
              en: ['Group tasks under concrete deliverables.', 'Highlight zero-slack critical path items.', 'Apply realistic duration estimates with buffer.'],
              zh: ['按可交付物归类工作包。', '标出无浮动时间的关键路径。', '合理估算工期并预留缓冲。'],
            },
            constraints: {
              fr: ['Chaque tâche doit produire un livrable tangible.', 'Éviter les dépendances circulaires entre lots.'],
              en: ['Every task must yield a verifiable artifact.', 'Eliminate circular dependencies across teams.'],
              zh: ['每项任务必须对应明确产出物。', '消除模块间的循环依赖。'],
            },
            weeks: [2, 4],
            resources: [
              { title: { fr: 'Guide découpage WBS & chemin critique', en: 'WBS & Critical Path Guide', zh: 'WBS分解与关键路径指南' }, type: 'guide', queryOrUrl: docUrl('work breakdown structure WBS critical path method') },
            ],
            keywords: ['wbs', 'jalons', 'planning', 'critique'],
          },
          {
            name: { fr: 'Spécifications & Ressources', en: 'Specs & Resource Allocation', zh: '实施规范与资源配置' },
            objective: { fr: 'Sécuriser outils, compétences et budget par lot.', en: 'Assign tools, skills, and budget per workstream.', zh: '落实各工作包所需工具、人力与预算。' },
            deliverable: { fr: 'Matrice RACI et budget réparti par phase.', en: 'RACI matrix and phased resource plan.', zh: 'RACI责任矩阵与分阶段资源表。' },
            steps: {
              fr: ['Associer responsables, contributeurs et valideurs.', 'Confirmer disponibilité des outils ou partenaires.', 'Valider le plan de dépense avant lancement.'],
              en: ['Assign Responsible, Accountable, and Reviewer roles.', 'Confirm tool and vendor availability.', 'Approve spending schedule prior to kickoff.'],
              zh: ['明确执行、负责与审定角色。', '确认关键工具与合作方档期。', '开工前批准分期支出计划。'],
            },
            constraints: {
              fr: ['Capacité réelle disponible (éviter surcharge > 85 %).', 'Documentation centralisée accessible à tous.'],
              en: ['Avoid allocating team capacity above 85%.', 'Maintain one single source of truth.'],
              zh: ['避免团队负荷率长期超过85%。', '建立唯一可信文档源。'],
            },
            weeks: [3, 4],
            resources: [
              { title: { fr: 'Guide matrice RACI projet', en: 'RACI Matrix Best Practices', zh: 'RACI 责任矩阵实践' }, type: 'doc', queryOrUrl: docUrl('RACI matrix project management template guide') },
            ],
            keywords: ['raci', 'ressources', 'budget', 'outils'],
          },
        ],
      },
      {
        name: { fr: 'Exécution & Production', en: 'Execution & Delivery', zh: '核心执行与产出' },
        role: { fr: 'Réalisation itérative des livrables clés', en: 'Iterative production of core deliverables', zh: '按迭代推进并交付核心成果' },
        weight: 28,
        subSpheres: [
          {
            name: { fr: 'Prototype / Première version', en: 'Pilot / First Complete Version', zh: '首版原型 / 核心产出' },
            objective: { fr: 'Valider rapidement la faisabilité avant déploiement large.', en: 'Prove feasibility early before full-scale execution.', zh: '在全面铺开前快速验证方案可行性。' },
            deliverable: { fr: 'Version pilote testable avec retour utilisateurs.', en: 'Testable pilot artifact with user feedback.', zh: '可测试的首版成果与反馈记录。' },
            steps: {
              fr: ['Produire le livrable central en priorité.', 'Tester en conditions réelles auprès d’un petit groupe.', 'Intégrer les ajustements prioritaires.'],
              en: ['Produce the central deliverable first.', 'Pilot with a small real-world group.', 'Apply high-impact revisions promptly.'],
              zh: ['优先完成最核心成果物。', '在小范围内开展真实场景验证。', '快速吸纳高价值改进建议。'],
            },
            constraints: {
              fr: ['Points d’avancement courts et réguliers.', 'Gel des versions validées.'],
              en: ['Short, recurring progress check-ins.', 'Version every approved milestone artifact.'],
              zh: ['保持短频快进度同步机制。', '对通过评审的里程碑成果做版本冻结。'],
            },
            weeks: [4, 8],
            resources: [
              { title: { fr: 'Guide exécution agile par livrables', en: 'Iterative Delivery Guide', zh: '迭代式交付管理指南' }, type: 'guide', queryOrUrl: docUrl('iterative milestone project delivery best practices') },
            ],
            keywords: ['pilote', 'prototype', 'execution', 'iteration'],
          },
          {
            name: { fr: 'Contrôle qualité & Documentation', en: 'Quality Review & Docs', zh: '质量验收与文档归档' },
            objective: { fr: 'Garantir conformité, fiabilité et passation propre.', en: 'Verify quality standards and clean handover docs.', zh: '确保交付质量达标且交接资料完整。' },
            deliverable: { fr: 'Checklist qualité signée et documentation finale.', en: 'Signed QA checklist and handover documentation.', zh: '签署版质量核查表与交接手册。' },
            steps: {
              fr: ['Vérifier chaque critère de la charte initiale.', 'Corriger écarts et anomalies résiduelles.', 'Finaliser guide d’utilisation et archive du dossier.'],
              en: ['Audit against every baseline charter criterion.', 'Close remaining gaps and defects.', 'Finalize user guide and archive project package.'],
              zh: ['逐条对照章程标准执行验收。', '闭环整改遗留问题与瑕疵。', '完善使用手册并完成项目归档。'],
            },
            constraints: {
              fr: ['Validation indépendante recommandée avant clôture.', 'Zéro action critique ouverte à la livraison.'],
              en: ['Independent review recommended pre-release.', 'Zero open critical items at handover.'],
              zh: ['结项前建议引入独立复核。', '交付时严禁遗留关键阻断问题。'],
            },
            weeks: [7, 10],
            resources: [
              { title: { fr: 'Checklist clôture & bilan projet', en: 'Project Closure Checklist', zh: '项目验收与结项核查表' }, type: 'checklist', queryOrUrl: docUrl('project closure handover QA checklist') },
            ],
            keywords: ['qualite', 'recette', 'documentation', 'cloture'],
          },
        ],
      },
    ],
    risks: [
      {
        label: { fr: 'Objectifs flous générant des allers-retours coûteux', en: 'Unclear goals causing costly rework', zh: '目标不明确导致反复返工' },
        severity: 'high',
        mitigation: { fr: 'Verrouiller la charte et les livrables avant production.', en: 'Lock charter and acceptance criteria pre-build.', zh: '开工前锁定章程与验收标准。' },
      },
      {
        label: { fr: 'Glissement de délai sur le chemin critique', en: 'Critical-path schedule slip', zh: '关键路径工期延误' },
        severity: 'medium',
        mitigation: { fr: 'Suivi hebdomadaire et marge tampon dédiée.', en: 'Weekly tracking with dedicated schedule buffer.', zh: '每周跟踪并预留缓冲时间。' },
      },
    ],
    resources: [
      { role: { fr: 'Pilote de projet', en: 'Project Lead', zh: '项目负责人' }, allocation: { fr: '100 %', en: '100%', zh: '100%' } },
      { role: { fr: 'Contributeurs métier', en: 'Domain Contributors', zh: '业务执行成员' }, allocation: { fr: 'Selon lots', en: 'Per phase', zh: '按阶段投入' } },
    ],
  },
};
