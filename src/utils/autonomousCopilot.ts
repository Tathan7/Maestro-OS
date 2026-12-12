import { derivative, evaluate, format, simplify } from 'mathjs';
import type {
  ComptaState,
  ComptaTab,
  CopilotAction,
  CopilotMessage,
  CopilotPersonaId,
  LangCode,
  ProjectData,
  SelectionState,
} from '../types/maestro';
import { fmtMoney } from '../data/presets';
import {
  getScopedLearningMemory,
  translateAdaptiveDifficulty,
} from './learningMemory';
import { safeJsonParse } from './safeJson';
import {
  extractNumericSeriesFromProject,
  extractNumericSeriesFromText,
  parseNumericToken,
  runAdfTest,
  runArdlEstimation,
  runBidirectionalGrangerTest,
  type NumericSeries,
} from './econometricsEngine';
import { getActiveAiEngineSummary } from './aiProviderConfig';
import { isWebLlmReady } from './webLlmEngine';

export interface AutonomousReply {
  text: string;
  stage: 'action' | 'chat' | 'math' | 'wiki' | 'project';
  actions?: CopilotAction[];
  suggestWebGpu?: boolean;
}

export function parseCopilotActionsFromText(rawText: string): {
  cleanText: string;
  actions: CopilotAction[];
} {
  const actions: CopilotAction[] = [];
  const blockRegex = /```maestro-action\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(rawText)) !== null) {
    const parsed = safeJsonParse<{ actions?: CopilotAction[] }>(match[1] || '');
    if (parsed.ok && parsed.data && Array.isArray(parsed.data.actions)) {
      for (const act of parsed.data.actions) {
        if (act && typeof act === 'object' && typeof act.type === 'string') {
          actions.push(act);
        }
      }
    }
  }
  const cleanText = rawText.replace(blockRegex, '').trim();
  return { cleanText, actions };
}

function detectAutonomousActions(
  question: string,
  projectData: ProjectData,
  selection: SelectionState,
  lang: LangCode
): { text: string; actions: CopilotAction[] } | null {
  const q = question.trim();
  const lower = q.toLowerCase();

  // 1. Switch view mode (3D / Classic)
  if (
    /\b(passe|bascul|mets?|affiche|switch|change)\b.*\b(classique|classic|éditorial|editorial|tableau|列表|经典)\b/i.test(
      lower
    ) ||
    /(?:切换|打开).*(?:经典|列表)/.test(q)
  ) {
    return {
      actions: [{ type: 'set_view_mode', mode: 'classic' }],
      text:
        lang === 'en'
          ? 'Switched to **Editorial Classic View**.'
          : lang === 'zh'
            ? '已切换至 **经典编辑视图**。'
            : 'Passage en **Vue Classique Éditoriale** effectué.',
    };
  }
  if (
    /\b(passe|bascul|mets?|affiche|switch|change|reviens)\b.*\b(3d|univers|plan[èe]t|orbit|3D)\b/i.test(
      lower
    ) ||
    /(?:切换|回到).*3d/i.test(q)
  ) {
    return {
      actions: [{ type: 'set_view_mode', mode: '3d' }],
      text:
        lang === 'en'
          ? 'Switched back to the **3D Orbit Universe**.'
          : lang === 'zh'
            ? '已切换回 **3D 行星宇宙视图**。'
            : 'Retour à la **Vue Univers 3D** effectué.',
    };
  }

  // 2. Switch to Compta mode or open Compta OS
  if (
    /\b(passe|activ|ouvr|lance|open|switch|enable)\b.*\b(compta|comptabilit|paie|payslip|bilan|tva|vat|amort|accounting)\b/i.test(
      lower
    ) ||
    /(?:开启|打开|切换).*(?:财务|会计|工资|资产负债表)/.test(q)
  ) {
    let tab: ComptaTab = 'pnl';
    if (/\b(paie|salaire|payslip)\b/i.test(lower)) tab = 'payslip';
    else if (/\b(tva|vat|journal|fec)\b/i.test(lower)) tab = 'vat';
    else if (/\b(bilan|actif|passif|balance)\b/i.test(lower)) tab = 'bilan';
    else if (/\b(amort|immobilisation|asset)\b/i.test(lower)) tab = 'amort';

    const shouldEnable = !projectData.isComptaMode || /\b(mode compta|compta mode|财务模式)\b/i.test(lower);
    const actions: CopilotAction[] = shouldEnable
      ? [
          { type: 'set_compta_mode', enabled: true, openStudio: true },
          { type: 'open_compta', tab },
        ]
      : [{ type: 'open_compta', tab }];

    return {
      actions,
      text:
        lang === 'en'
          ? `**Compta OS** activated and opened on tab \`${tab.toUpperCase()}\`.`
          : lang === 'zh'
            ? `已启用并打开 **Compta OS**（标签：\`${tab.toUpperCase()}\`）。`
            : `**Module Compta OS** activé et ouvert sur l'onglet \`${tab.toUpperCase()}\`.`,
    };
  }

  // 3. Create N planets: e.g. "Crée 4 planètes pour ce projet" / "Create 3 planets"
  const createCountMatch = q.match(
    /(?:cr[ée]e[rz]?|g[ée]n[èe]re[rz]?|ajoute[rz]?|create|generate|add|创建|生成)\s+(\d{1,2})\s+(?:plan[èe]tes?|p[ôo]les?|spheres?|planets?|poles?|模块|行星)/i
  );
  if (createCountMatch) {
    const count = Math.max(1, Math.min(8, Number(createCountMatch[1]) || 4));
    const templates: Record<LangCode, Array<{ name: string; role: string; subSpheres: string[] }>> = {
      fr: [
        { name: 'Cadrage & Gouvernance', role: 'Pilotage stratégique, gouvernance et feuille de route', subSpheres: ['Note de cadrage', 'Planification'] },
        { name: 'Finance & Budget', role: 'Modélisation budgétaire, coûts et rentabilité', subSpheres: ['Budget prévisionnel', 'Suivi trésorerie'] },
        { name: 'Opérations & Production', role: 'Exécution opérationnelle, processus et livrables', subSpheres: ['Cahier opérationnel', 'Contrôle qualité'] },
        { name: 'Juridique & Conformité', role: 'Contrats, conformité réglementaire et gestion des risques', subSpheres: ['Registre conformité', 'Contrats clés'] },
        { name: 'Marché & Croissance', role: 'Positionnement, acquisition et déploiement', subSpheres: ['Étude marché', 'Plan d’acquisition'] },
        { name: 'Données & KPI', role: 'Indicateurs de performance et pilotage analytique', subSpheres: ['Tableau KPI', 'Audit données'] },
      ],
      en: [
        { name: 'Strategy & Governance', role: 'Strategic steering, governance and roadmap', subSpheres: ['Project Charter', 'Milestones'] },
        { name: 'Finance & Budget', role: 'Budget modeling, costs and unit economics', subSpheres: ['Forecast Model', 'Cashflow'] },
        { name: 'Operations & Delivery', role: 'Execution workflows, operations and QA', subSpheres: ['Runbook', 'Quality Audit'] },
        { name: 'Legal & Compliance', role: 'Contracts, regulatory compliance and risk', subSpheres: ['Compliance Matrix', 'Key Contracts'] },
        { name: 'Growth & Market', role: 'Positioning, go-to-market and customer acquisition', subSpheres: ['Market Analysis', 'GTM Plan'] },
        { name: 'Data & KPIs', role: 'Performance metrics and analytical reporting', subSpheres: ['KPI Dashboard', 'Data Audit'] },
      ],
      zh: [
        { name: '战略与治理', role: '项目顶层规划、治理机制与路线图', subSpheres: ['立项章程', '里程碑计划'] },
        { name: '财务与预算', role: '预算建模、成本控制与现金流', subSpheres: ['财务预测表', '资金追踪'] },
        { name: '运营与交付', role: '日常执行流程与交付质量管理', subSpheres: ['执行手册', '质量审计'] },
        { name: '法务与合规', role: '合同审阅、监管合规与风险防范', subSpheres: ['合规清单', '核心合同'] },
        { name: '市场与增长', role: '市场定位、客户获取与推广计划', subSpheres: ['市场分析', '增长策略'] },
        { name: '数据与指标', role: '核心绩效指标与分析报表', subSpheres: ['KPI 看板', '数据审计'] },
      ],
    };
    const pool = templates[lang] || templates.fr;
    const planets = Array.from({ length: count }, (_, idx) => {
      const tpl = pool[idx % pool.length];
      return idx < pool.length
        ? tpl
        : {
            name: `${tpl.name} ${idx + 1}`,
            role: tpl.role,
            subSpheres: tpl.subSpheres,
          };
    });

    return {
      actions: [{ type: 'create_planets', planets }],
      text:
        lang === 'en'
          ? `Created **${count} planet(s)** in the 3D universe: ${planets.map((p) => `**${p.name}**`).join(', ')}.`
          : lang === 'zh'
            ? `已在 3D 宇宙中创建 **${count} 个行星模块**：${planets.map((p) => `**${p.name}**`).join('、')}。`
            : `**${count} planète(s)** créée(s) dans l'univers : ${planets.map((p) => `**${p.name}**`).join(', ')}.`,
    };
  }

  // 4. Create single named planet: "Crée une planète Marketing"
  const createOnePlanet = q.match(
    /(?:cr[ée]e[rz]?|ajoute[rz]?|create|add|创建|新增)\s+(?:une?\s+|a\s+|new\s+)?(?:plan[èe]te|p[ôo]le|planet|pole|行星|模块)\s+(?:appel[ée]e?\s+|nomm[ée]e?\s+)?[«"']?([^»"'\n?!]{2,50})[»"']?/i
  );
  if (createOnePlanet) {
    const name = createOnePlanet[1].trim();
    return {
      actions: [
        {
          type: 'create_planets',
          planets: [
            {
              name,
              role:
                lang === 'en'
                  ? `Dedicated operational pole for ${name}`
                  : lang === 'zh'
                    ? `${name} 专属运营模块`
                    : `Pôle opérationnel dédié à ${name}`,
              subSpheres: [],
            },
          ],
        },
      ],
      text:
        lang === 'en'
          ? `Planet **${name}** has been added to your universe.`
          : lang === 'zh'
            ? `行星模块 **${name}** 已添加至当前项目。`
            : `La planète **${name}** a été ajoutée à votre univers.`,
    };
  }

  // 5. Add a subsphere: "Ajoute une sous-sphère Budget"
  const addSubMatch = q.match(
    /(?:ajoute[rz]?|cr[ée]e[rz]?|add|create|添加|新增)\s+(?:une?\s+|a\s+)?(?:sous[- ]?sph[èe]re|composant|t[âa]che|livrable|sub[- ]?sphere|subsphere|子球|任务)\s+[«"']?([^»"'\n?!]{2,50})[»"']?/i
  );
  if (addSubMatch) {
    const subName = addSubMatch[1].trim();
    const targetPoleIdx =
      selection.poleIdx >= 0 && selection.poleIdx < projectData.poles.length
        ? selection.poleIdx
        : 0;
    return {
      actions: [
        {
          type: 'add_subsphere',
          poleIndex: targetPoleIdx,
          name: subName,
          keywords: subName
            .toLowerCase()
            .split(/\s+/)
            .filter((w) => w.length > 2)
            .slice(0, 4),
        },
      ],
      text:
        lang === 'en'
          ? `Sub-sphere **${subName}** added${projectData.poles[targetPoleIdx] ? ` to **${projectData.poles[targetPoleIdx].name}**` : ''}.`
          : lang === 'zh'
            ? `已添加子球 **${subName}**${projectData.poles[targetPoleIdx] ? ` 至 **${projectData.poles[targetPoleIdx].name}**` : ''}。`
            : `Sous-sphère **${subName}** ajoutée${projectData.poles[targetPoleIdx] ? ` au pôle **${projectData.poles[targetPoleIdx].name}**` : ''}.`,
    };
  }

  // 6. Rename pole: "Renomme le pôle 1 en Stratégie"
  const renamePoleMatch = q.match(
    /(?:renomme[rz]?|rename|重命名)\s+(?:le\s+|la\s+|the\s+)?(?:plan[èe]te|p[ôo]le|planet|pole|行星|模块)?\s*(\d+)\s+(?:en|to|as|为)\s+[«"']?([^»"'\n?!]{2,50})[»"']?/i
  );
  if (renamePoleMatch) {
    const poleIndex = Math.max(0, Number(renamePoleMatch[1]) - 1);
    const newName = renamePoleMatch[2].trim();
    return {
      actions: [{ type: 'rename_pole', poleIndex, newName }],
      text:
        lang === 'en'
          ? `Pole #${poleIndex + 1} renamed to **${newName}**.`
          : lang === 'zh'
            ? `已将第 ${poleIndex + 1} 个模块重命名为 **${newName}**。`
            : `Le pôle #${poleIndex + 1} a été renommé en **${newName}**.`,
    };
  }

  // 7. Delete pole: "Supprime le pôle 2"
  const deletePoleMatch = q.match(
    /(?:supprime[rz]?|efface[rz]?|retire[rz]?|delete|remove|删除)\s+(?:le\s+|la\s+|the\s+)?(?:plan[èe]te|p[ôo]le|planet|pole|行星|模块)\s*(\d+)/i
  );
  if (deletePoleMatch) {
    const poleIndex = Math.max(0, Number(deletePoleMatch[1]) - 1);
    return {
      actions: [{ type: 'delete_pole', poleIndex }],
      text:
        lang === 'en'
          ? `Deleted pole #${poleIndex + 1} from the universe.`
          : lang === 'zh'
            ? `已从宇宙中删除第 ${poleIndex + 1} 个模块。`
            : `Le pôle #${poleIndex + 1} a été supprimé de l'univers.`,
    };
  }

  return null;
}

function normalizeMathQuery(raw: string): string {
  let expr = raw.trim();
  // Strip French calculation prefixes
  expr = expr
    .replace(
      /^(calcule[rz]?|calculer|combien fait|que vaut|évalue[rz]?|résous|resous|résoudre|resoudre|converti[rs]?|conversion de)\s+/i,
      ''
    )
    .replace(/\?+$/, '')
    .trim();

  // Replace unicode / French math tokens
  expr = expr
    .replace(/π/g, 'pi')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\bpi\s+au\s+carr[ée]e?\b/gi, 'pi^2')
    .replace(/\bau\s+carr[ée]e?\b/gi, '^2')
    .replace(/\bau\s+cube\b/gi, '^3')
    .replace(/\bpuissance\s+/gi, '^')
    .replace(/\bracine\s+carr[ée]e\s+de\s+([a-zA-Z0-9_.()+-]+)/gi, 'sqrt($1)')
    .replace(/\bracine\s+de\s+([a-zA-Z0-9_.()+-]+)/gi, 'sqrt($1)')
    .replace(/\bexponentielle\s+de\s+([a-zA-Z0-9_.()+-]+)/gi, 'exp($1)')
    .replace(/\bmodulo\b/gi, ' mod ')
    .replace(/\bdivis[ée]\s+par\b/gi, ' / ')
    .replace(/\bmultipli[ée]\s+par\b/gi, ' * ')
    .replace(/\bfois\b/gi, ' * ')
    .replace(/\bplus\b/gi, ' + ')
    .replace(/\bmoins\b/gi, ' - ')
    .replace(/\ben\s+(m\/s|km\/h|miles|cm|m|km|kg|g|rad|deg)\b/gi, ' to $1')
    .replace(/(\d+),(\d+)/g, '$1.$2');

  return expr.trim();
}

export function evalMathExpression(question: string): {
  expression: string;
  result: string;
  explanation: string;
} | null {
  const lower = question.toLowerCase();

  // Derivative request: "dérivée de x^3 + 2x"
  const derivMatch = question.match(
    /d[ée]riv[ée]e\s+(?:de\s+)?(.+?)(?:\s+par\s+rapport\s+[àa]\s+([a-z]))?$/i
  );
  if (derivMatch) {
    try {
      const expr = normalizeMathQuery(derivMatch[1]);
      const variable = derivMatch[2] || 'x';
      const d = derivative(expr, variable);
      const simp = simplify(d).toString();
      return {
        expression: `d/d${variable}(${expr})`,
        result: simp,
        explanation: `Dérivation symbolique par rapport à \`${variable}\`.`,
      };
    } catch {
      return null;
    }
  }

  // Must look intentionally mathematical or numeric
  const hasMathCue =
    /[+\-*/^=()]/.test(question) ||
    /π/.test(question) ||
    /\b(calcul|combien|racine|sqrt|cos|sin|tan|log|ln|exp|mod|modulo|pi|carr[ée]|cube|deg|rad|km\/h|m\/s)\b/i.test(
      lower
    );

  // Avoid triggering mathjs on accounting/file words unless there is an explicit formula
  const looksLikeBusinessText =
    /\b(fichier|document|audit|projet|p[ôo]le|sph[èe]re|bilan|ebe|bfr|frng|paie|urssaf|tva|strat[ée]gie|id[ée]e)\b/i.test(
      lower
    ) && !/[+\-*/^]/.test(question);

  if (!hasMathCue || looksLikeBusinessText) {
    return null;
  }

  const normalized = normalizeMathQuery(question);
  if (!normalized || normalized.length > 140) return null;

  try {
    const val: unknown = evaluate(normalized);
    if (typeof val === 'function' || typeof val === 'undefined') return null;
    const formatted =
      typeof val === 'number'
        ? format(val, { precision: 12 })
        : String(val);

    return {
      expression: normalized,
      result: formatted,
      explanation: `Évaluation scientifique exacte via \`math.js\`.`,
    };
  } catch {
    return null;
  }
}

async function queryWikipediaLang(
  lang: 'fr' | 'en' | 'zh',
  searchTerm: string
): Promise<{ title: string; extract: string; url: string } | null> {
  const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    searchTerm
  )}&srlimit=1&format=json&origin=*`;

  const searchResp = await fetch(searchUrl);
  if (!searchResp.ok) return null;
  const searchData = (await searchResp.json()) as {
    query?: { search?: Array<{ title?: string }> };
  };
  const topTitle = searchData.query?.search?.[0]?.title;
  if (!topTitle) return null;

  const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    topTitle.replace(/ /g, '_')
  )}`;
  const sumResp = await fetch(summaryUrl);
  if (!sumResp.ok) return null;
  const sumData = (await sumResp.json()) as {
    title?: string;
    extract?: string;
    content_urls?: { desktop?: { page?: string } };
  };

  if (!sumData.extract) return null;
  return {
    title: sumData.title || topTitle,
    extract: sumData.extract,
    url:
      sumData.content_urls?.desktop?.page ||
      `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(topTitle.replace(/ /g, '_'))}`,
  };
}

function detectConversationalIntent(
  question: string,
  projectData: ProjectData,
  lang: LangCode,
  persona?: CopilotPersonaId
): { text: string; suggestWebGpu: boolean } | null {
  const q = question.trim();
  const lower = q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (!q) return null;

  const summary = getActiveAiEngineSummary(lang);
  const webGpuReady = isWebLlmReady();
  const canSuggestWebGpu = !webGpuReady && summary.statusColor === 'amber';
  const activePersona: CopilotPersonaId =
    persona ??
    (projectData.isStudyMode
      ? 'study'
      : projectData.isComptaMode
        ? 'compta'
        : projectData.poles.length > 0
          ? 'project'
          : 'nu');

  const engineLine =
    lang === 'en'
      ? `Right now I am running on **${summary.poweredByText}** (${summary.costLabel}).`
      : lang === 'zh'
        ? `目前正在为您运行的是 **${summary.poweredByText}**（${summary.costLabel}）。`
        : `En ce moment, je fonctionne avec **${summary.poweredByText}** (${summary.costLabel}).`;

  const webGpuPitch = canSuggestWebGpu
    ? lang === 'en'
      ? `\n\nIf you want richer free local reasoning right in your browser (without an API key), click **⚡ Activate Free WebGPU Brain** below.`
      : lang === 'zh'
        ? `\n\n如需直接在浏览器内启用更强大的本地推理大脑（免费、无需密钥），可点击下方的 **⚡ 启用免费 WebGPU 大脑**。`
        : `\n\nSi vous souhaitez un raisonnement conversationnel complet directement dans votre navigateur (100 % gratuit et sans clé API), cliquez sur **⚡ Activer le cerveau WebGPU gratuit** juste ci-dessous.`
    : '';

  // 1. Identity / "tu es quel IA ?" / "who are you?"
  const isIdentityAsk =
    /\b(tu es quel|quel(le)? ia|quel modele|quel moteur|qui es[- ]tu|tu es qui|c est quoi ton ia|tu utilises quoi|ton cerveau|who are you|what ai|which ai|which model|what model|your engine)\b/i.test(
      lower
    ) || /(?:你是谁|什么模型|什么ai|哪个引擎)/i.test(q);

  if (isIdentityAsk) {
    if (lang === 'en') {
      return {
        suggestWebGpu: canSuggestWebGpu,
        text: [
          `I am the **Maestro OS Copilot** (active profile: **${activePersona.toUpperCase()}**).`,
          '',
          engineLine,
          '',
          `Even in instant local mode, I can organize your folders, compute math/econometrics, audit uploaded documents, analyze accounting metrics, and structure your study sheets.${webGpuPitch}`,
        ].join('\n'),
      };
    }
    if (lang === 'zh') {
      return {
        suggestWebGpu: canSuggestWebGpu,
        text: [
          `我是 **Maestro OS 智能副驾**（当前人格：**${activePersona.toUpperCase()}**）。`,
          '',
          engineLine,
          '',
          `即使在即时轻量模式下，我也能帮您创建和管理文件夹、进行科学计算与计量分析、检索文档内容、核算财务数据并整理学习笔记。${webGpuPitch}`,
        ].join('\n'),
      };
    }
    return {
      suggestWebGpu: canSuggestWebGpu,
      text: [
        `Je suis le **Copilote de Maestro OS** (mode actif : **${activePersona.toUpperCase()}**).`,
        '',
        engineLine,
        '',
        `Même sans modèle cloud, je peux piloter vos dossiers et sous-dossiers, effectuer des calculs scientifiques ou économétriques, analyser vos fichiers importés, suivre votre Compta OS et synthétiser vos cours.${webGpuPitch}`,
      ].join('\n'),
    };
  }

  // 2. Greetings
  const isGreeting =
    /^(?:bonjour|bonsoir|salut|coucou|hello|hi|hey|yo|good morning|good afternoon|good evening|hola|你好|嗨|早安|晚上好)[!.,?\s]*$/i.test(
      lower
    ) ||
    /^(?:bonjour|salut|coucou|hello|hi|hey)\s+(?:maestro|copilot|ia|ai)[!.,?\s]*$/i.test(
      lower
    );

  if (isGreeting) {
    const scopeHint =
      projectData.poles.length > 0
        ? lang === 'en'
          ? `Your workspace **${projectData.title}** currently has **${projectData.poles.length} folder(s)**.`
          : lang === 'zh'
            ? `您的工作区 **${projectData.title}** 当前共有 **${projectData.poles.length} 个文件夹**。`
            : `Votre espace **${projectData.title}** contient actuellement **${projectData.poles.length} dossier(s)**.`
        : lang === 'en'
          ? `Your workspace is ready — click **+ New Folder** or tell me what you want to build.`
          : lang === 'zh'
            ? `您的工作区已就绪 — 可点击 **+ 新建文件夹** 或直接告诉我您的目标。`
            : `Votre espace est prêt : dites-moi ce que vous voulez organiser, calculer ou réviser aujourd'hui.`;

    return {
      suggestWebGpu: canSuggestWebGpu,
      text:
        lang === 'en'
          ? `Hello! Nice to see you. ${engineLine}\n\n${scopeHint} How can I help you right now?`
          : lang === 'zh'
            ? `您好！很高兴为您服务。${engineLine}\n\n${scopeHint} 请问现在想让我帮您处理什么？`
            : `Bonjour ! Ravi de vous retrouver. ${engineLine}\n\n${scopeHint} Que souhaitez-vous faire ?`,
    };
  }

  // 3. How are you / Thanks / Polite small talk
  const isSmallTalk =
    /^(?:ca va|comment vas[- ]tu|tu vas bien|merci(?: beaucoup)?|super|genial|top|parfait|ok|d accord|cool|nice|thanks|thank you|how are you|all good|谢谢|非常感谢|你好吗|不错|好的)[!.,?\s]*$/i.test(
      lower
    );

  if (isSmallTalk) {
    const isThanks = /merci|thank|谢谢/i.test(lower);
    if (isThanks) {
      return {
        suggestWebGpu: false,
        text:
          lang === 'en'
            ? `You're welcome! Let me know whenever you want to explore a folder, test a formula, or summarize a document.`
            : lang === 'zh'
              ? `不客气！随时告诉我您想整理文件夹、计算公式或总结文档。`
              : `Avec plaisir ! Je reste à vos côtés si vous voulez explorer un dossier, vérifier un calcul ou résumer un document.`,
      };
    }
    return {
      suggestWebGpu: canSuggestWebGpu,
      text:
        lang === 'en'
          ? `Doing great, thank you! ${engineLine} Ask me anything about **${projectData.title}** or your studies.`
          : lang === 'zh'
            ? `一切运行顺畅，谢谢！${engineLine} 随时向我提问关于 **${projectData.title}** 或课程复习的任何问题。`
            : `Tout fonctionne parfaitement, merci ! ${engineLine} Posez-moi une question sur **${projectData.title}**, un calcul ou un concept à éclaircir.`,
    };
  }

  // 4. Help / Capabilities
  const isHelpAsk =
    /\b(aide|help|que peux[- ]tu faire|tu sais faire quoi|comment ca marche|comment utiliser|fonctionnalites|what can you do|how do you work)\b/i.test(
      lower
    ) || /(?:你能做什么|怎么用|帮助|功能)/.test(q);

  if (isHelpAsk) {
    return {
      suggestWebGpu: canSuggestWebGpu,
      text:
        lang === 'en'
          ? [
              `Here is how I can help you right away:`,
              `- **Folders & 3D Space:** *"Create 4 planets for my startup"*, *"Add a sub-sphere Budget"*`,
              `- **Documents & Study:** Summarize your courses, inspect uploaded PDF/Word/Excel files, generate practice questions`,
              `- **Math & Accounting:** Exact formulas (\`derivative of x^3 + 2x\`), econometrics (ADF, Granger), or Compta OS KPIs`,
              `- **General Knowledge:** Ask *"What is..."* or *"Explain..."* for a clear synthesis`,
              webGpuPitch.trim(),
            ]
              .filter(Boolean)
              .join('\n')
          : lang === 'zh'
            ? [
                `我目前可以直接为您完成以下任务：`,
                `- **文件夹与 3D 空间：** 例如“创建 4 个模块”、“添加子球 预算表”`,
                `- **文档与课程学习：** 提取已上传的 PDF/Word/Excel 内容、整理重点与出题测试`,
                `- **科学计算与财务：** 公式推导、计量检验（ADF / Granger）及 Compta OS 财务指标分析`,
                `- **知识百科：** 提问“什么是……”即可获得精炼讲解`,
                webGpuPitch.trim(),
              ]
                .filter(Boolean)
                .join('\n')
            : [
                `Voici ce que je peux faire pour vous dès maintenant :`,
                `- **Dossiers & Univers 3D :** *« Crée 4 planètes pour ce projet »*, *« Ajoute une sous-sphère Budget »*`,
                `- **Documents & Révision :** Résumer un cours, fouiller vos PDF/Word/Excel importés, lancer un QCM`,
                `- **Maths, Économétrie & Compta :** Calculs exacts (\`dérivée de x^3 + 2x\`), tests ADF/Granger ou bilan Compta OS`,
                `- **Culture générale :** Posez *« Qu'est-ce que... »* pour obtenir une fiche claire et synthétique`,
                webGpuPitch.trim(),
              ]
                .filter(Boolean)
                .join('\n'),
    };
  }

  return null;
}

function extractWikiTopic(question: string): string | null {
  const q = question.trim();
  const lower = q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Do not hijack project / accounting / conversational / Maestro queries for Wikipedia
  if (
    /\b(mon projet|mes fichiers|mes documents|audit|auditer|sph[èe]re|p[ôo]le|compta os|fiche de paie|mon ebe|mon bfr|mon bilan|strat[ée]gie|maestro|copilote|copilot|webgpu|ollama|lm studio)\b/i.test(
      lower
    ) ||
    /\b(tu|toi|vous|je|moi|nous|you|me|my|your|ia|ai|bot|moteur|modele|model)\b/i.test(
      lower
    )
  ) {
    return null;
  }

  const patterns = [
    /^(?:qui est|qui etait)\s+(.+)/i,
    /^(?:c['’]est quoi|qu['’]est[- ]ce que(?:\s+c['’]est)?)\s+(.+)/i,
    /^(?:explique(?:-moi)?|defini[rs]?|definition de|parle(?:-moi)? de)\s+(.+)/i,
    /^(?:who is|who was|what is|what are|define|explain)\s+(.+)/i,
    /^(?:什么是|谁是|解释一下)\s*(.+)/i,
  ];

  for (const pat of patterns) {
    const m = q.match(pat);
    if (m && m[1]) {
      const candidate = m[1].replace(/[?!.]+$/, '').trim();
      if (candidate.length >= 2) return candidate;
    }
  }

  // Only treat bare phrases as Wikipedia topics if they look like 1-3 concrete noun phrases (no conversational question words or punctuation noise)
  if (!/[?]/.test(q)) {
    const words = q.replace(/[!.,]+$/, '').trim().split(/\s+/);
    if (
      words.length >= 1 &&
      words.length <= 3 &&
      words.every((w) => w.length >= 3) &&
      !/^(?:oui|non|yes|no|pourquoi|comment|quand|combien|why|how|when)$/i.test(
        words[0] || ''
      )
    ) {
      return words.join(' ');
    }
  }

  return null;
}

function reformulateWikipediaExtract(
  title: string,
  extract: string,
  url: string,
  lang: LangCode
): string {
  const sentences = extract
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 18);

  const lead = sentences[0] || extract.slice(0, 220);
  const keyPoints = sentences.slice(1, 3);

  const header =
    lang === 'en'
      ? `### ${title} — Quick Summary`
      : lang === 'zh'
        ? `### ${title} — 核心简述`
        : `### ${title} — En clair`;

  const pointsLabel =
    lang === 'en'
      ? '**Key points:**'
      : lang === 'zh'
        ? '**核心要点：**'
        : '**Points essentiels :**';

  const sourceLabel =
    lang === 'en'
      ? 'Source (Wikipedia)'
      : lang === 'zh'
        ? '参考来源（维基百科）'
        : 'Pour approfondir (Wikipédia)';

  const lines = [header, lead];
  if (keyPoints.length > 0) {
    lines.push(pointsLabel);
    keyPoints.forEach((pt) => lines.push(`- ${pt}`));
  }
  lines.push(`[${sourceLabel}](${url})`);
  return lines.join('\n\n');
}

function analyzeProjectLocally(
  question: string,
  projectData: ProjectData,
  comptaState: ComptaState,
  selection: SelectionState,
  history: CopilotMessage[],
  lang: LangCode,
  persona?: CopilotPersonaId
): string {
  const lower = question.toLowerCase();
  const isEn = lang === 'en';
  const isZh = lang === 'zh';
  const activePersona: CopilotPersonaId =
    persona ??
    (projectData.isStudyMode
      ? 'study'
      : projectData.isComptaMode
        ? 'compta'
        : projectData.poles.length > 0
          ? 'project'
          : 'nu');

  if (activePersona === 'study' || (projectData.isStudyMode && projectData.studyData)) {
    const sd = projectData.studyData;
    const mem = getScopedLearningMemory(sd?.subject, sd?.chapters);
    const localizedDiff = translateAdaptiveDifficulty(mem.difficulty, lang);
    const isWeaknessAsk =
      /\b(lacune|faible|faiblesse|manque|weak|gap|spots|difficile)\b/i.test(lower) ||
      /(?:薄弱|短板|不足)/.test(question);
    const isQuizAsk =
      /\b(quiz|question|examen|test|interro|exam|qcm|真题|测验|考题)\b/i.test(lower);
    const isExampleAsk =
      /\b(exemple|concret|cas|analogie|example|concrete|案例|举例)\b/i.test(lower);

    if (sd) {
      const searchable = `${sd.generatedCourseContent || ''}\n${sd.courseText || ''}`;
      const courseLines = searchable
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(
          (l) =>
            l.length > 20 &&
            !l.includes('|') &&
            !/^---/.test(l) &&
            !/^===/.test(l)
        );
      const words = lower
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 3);
      const matches = courseLines.filter((l) =>
        words.some((w) => l.toLowerCase().includes(w))
      );

      if (isWeaknessAsk) {
        const weakList =
          mem.weakConcepts.length > 0
            ? mem.weakConcepts.slice(0, 6).map((c) => `- **${c}**`).join('\n')
            : isEn
              ? '- No critical gaps flagged yet — complete a Quiz or Mock Exam to calibrate.'
              : isZh
                ? '- 暂未检测到明显薄弱项 — 完成随堂测验或模拟考即可自动追踪。'
                : '- Aucune lacune critique détectée pour l’instant — lancez un QCM ou Examen Blanc pour calibrer.';
        return [
          isEn
            ? `### Priority Weak Spots — **${sd.subject}**`
            : isZh
              ? `### 优先强化薄弱点 — **${sd.subject}**`
              : `### Points faibles prioritaires — **${sd.subject}**`,
          weakList,
          isEn
            ? `\n- **Adaptive level:** \`${localizedDiff}\` · **Global Avg:** \`${mem.avgGlobalScorePct}%\``
            : isZh
              ? `\n- **自适应难度：** \`${localizedDiff}\` · **总均分：** \`${mem.avgGlobalScorePct}%\``
              : `\n- **Niveau adaptatif :** \`${localizedDiff}\` · **Moyenne globale :** \`${mem.avgGlobalScorePct}%\``,
        ].join('\n');
      }

      if (isQuizAsk && sd.qcmQuestions.length > 0) {
        const qItem = sd.qcmQuestions[Math.floor(Math.random() * sd.qcmQuestions.length)];
        return [
          isEn
            ? `### Practice Exam Question — **${sd.subject}**`
            : isZh
              ? `### 模拟考实战提问 — **${sd.subject}**`
              : `### Question d'entraînement — **${sd.subject}**`,
          `**${qItem.question}**`,
          ...qItem.options.map((opt, idx) => `${idx + 1}. ${opt}`),
          isEn
            ? `\n*Reply with choice 1–4 and I will verify your reasoning.*`
            : isZh
              ? `\n*回复选项 1-4，我将为你逐项解析原因。*`
              : `\n*Répondez avec le numéro (1 à 4) et je corrigerai votre raisonnement.*`,
        ].join('\n');
      }

      const isSummaryAsk =
        /\b(r[ée]sum|synth[èe]se|summari|overview|fil\s*conducteur|grandes?\s*lignes?)\b/i.test(
          lower
        ) || /(?:总结|概括|主线|大纲)/.test(question);

      if (isSummaryAsk) {
        const chapterGuide = (sd.chapters || [])
          .slice(0, 8)
          .map(
            (ch, idx) =>
              `- **${idx + 1}. ${ch.title}**${ch.concepts.length ? ` (${ch.concepts.slice(0, 3).join(', ')})` : ''}`
          )
          .join('\n');
        const formulas = sd.summaryBlocks
          .filter((b) => b.category === 'formula')
          .slice(0, 4);
        const mechanisms = sd.summaryBlocks
          .filter((b) => b.category === 'definition' || b.category === 'example')
          .slice(0, 5);
        const traps = sd.summaryBlocks
          .filter((b) => b.category === 'trap')
          .slice(0, 4);

        const h = isEn
          ? {
              title: `### Structured Course Synthesis — **${sd.subject}**`,
              guide: '#### 1. Guiding Ideas & Chapter Map',
              formula: '#### 2. Key Formulas & Quantitative Rules',
              mech: '#### 3. Core Mechanisms & Applications',
              trap: '#### 4. Classic Exam Traps',
              noFormula: '- Verify exact equations and thresholds across each chapter.',
              noTrap: '- Watch for buyer/seller and fixed/floating polarity inversions.',
            }
          : isZh
            ? {
                title: `### 课程全局结构化总结 — **${sd.subject}**`,
                guide: '#### 1. 核心主线与章节脉络',
                formula: '#### 2. 关键公式与量化法则',
                mech: '#### 3. 核心运作机制与应用实例',
                trap: '#### 4. 常见考试陷阱与边界条件',
                noFormula: '- 重点核对各章中的核心方程、临界条件与参数含义。',
                noTrap: '- 注意区分易混淆方向（买方/卖方、固定/浮动、权利/义务）。',
              }
            : {
                title: `### Synthèse Structurée du Cours — **${sd.subject}**`,
                guide: '#### 1. Idées directrices & Fil conducteur',
                formula: '#### 2. Formules & Lois clés',
                mech: '#### 3. Mécanismes & Applications étape par étape',
                trap: '#### 4. Pièges d’examen & Cas limites',
                noFormula: '- Vérifiez les équations exactes, seuils et paramètres de chaque chapitre.',
                noTrap: '- Attention aux inversions classiques (acheteur/vendeur, fixe/variable, droit/obligation).',
              };

        return [
          h.title,
          '',
          h.guide,
          chapterGuide || `- **${sd.subject}**`,
          '',
          h.formula,
          formulas.length > 0
            ? formulas.map((f) => `- **${f.title}** : ${f.content}`).join('\n')
            : h.noFormula,
          '',
          h.mech,
          mechanisms.length > 0
            ? mechanisms.map((m) => `- **${m.title}** : ${m.content}`).join('\n')
            : sd.summaryBlocks
                .slice(0, 3)
                .map((b) => `- **${b.title}** : ${b.content}`)
                .join('\n'),
          '',
          h.trap,
          traps.length > 0
            ? traps.map((tr) => `- **${tr.title}** : ${tr.content}`).join('\n')
            : h.noTrap,
        ].join('\n');
      }

      if (isExampleAsk) {
        const exampleBlocks = sd.summaryBlocks.filter((b) => b.category === 'example');
        if (exampleBlocks.length > 0) {
          return [
            `### ${sd.subject} — ${exampleBlocks[0].title}`,
            exampleBlocks[0].content,
          ].join('\n\n');
        }
      }

      const adaptiveFooter =
        mem.weakConcepts.length > 0
          ? isEn
            ? `\n\n*Adaptive level: **${localizedDiff}** · Priority concepts: ${mem.weakConcepts.slice(0, 4).join(', ')}.*`
            : isZh
              ? `\n\n*自适应水平：**${localizedDiff}** · 优先复习概念：${mem.weakConcepts.slice(0, 4).join('、')}。*`
              : `\n\n*Niveau adaptatif : **${localizedDiff}** · Notions à consolider en priorité : ${mem.weakConcepts.slice(0, 4).join(', ')}.*`
          : isEn
            ? `\n\n*Adaptive level: **${localizedDiff}**.*`
            : isZh
              ? `\n\n*自适应水平：**${localizedDiff}**。*`
              : `\n\n*Niveau adaptatif : **${localizedDiff}**.*`;

      if (matches.length > 0) {
        return `### ${sd.subject}\n${matches
          .slice(0, 4)
          .map((m) => `> ${m.slice(0, 260)}`)
          .join('\n\n')}${adaptiveFooter}`;
      }
      return `${[
        `### ${sd.subject}`,
        ...sd.summaryBlocks.slice(0, 3).map((b) => `- **${b.title}:** ${b.content}`),
        isEn
          ? '- Ask a quiz question, Feynman explanation check, or math calculation.'
          : isZh
            ? '- 你可以随时提问课程细节、要求出题或进行数学计算。'
            : '- Posez une question précise sur votre cours ou lancez un des 7 modules de révision.',
      ].join('\n')}${adaptiveFooter}`;
    }

    // Study persona triggered manually via purple dot without an active StudyDataset yet
    return [
      isEn
        ? `### 🟣 Study Tutor Active — **${projectData.title}**`
        : isZh
          ? `### 🟣 学习导师已激活 — **${projectData.title}**`
          : `### 🟣 Tuteur Étudiant Actif — **${projectData.title}**`,
      isEn
        ? `- **Adaptive memory:** Level \`${localizedDiff}\`${mem.weakConcepts.length ? ` · Weak spots: ${mem.weakConcepts.slice(0, 4).join(', ')}` : ''}`
        : isZh
          ? `- **学习记忆库：** 难度 \`${localizedDiff}\`${mem.weakConcepts.length ? ` · 薄弱概念：${mem.weakConcepts.slice(0, 4).join('、')}` : ''}`
          : `- **Mémoire adaptative :** Niveau \`${localizedDiff}\`${mem.weakConcepts.length ? ` · Lacunes : ${mem.weakConcepts.slice(0, 4).join(', ')}` : ''}`,
      isEn
        ? `- Paste any concept to explain with examples/mnemonics, or launch the **Student Revision Space** in **+ Project** for 7 dedicated study modules.`
        : isZh
          ? `- 随时输入任意学科概念让我举例讲解，或在 **+ 新建项目** 中启动 **学生复习空间** 解锁 7 大复习模块。`
          : `- Posez-moi n’importe quelle notion à vulgariser avec exemples & moyens mnémotechniques, ou ouvrez **+ Projet → Espace Révision** pour générer vos 7 modules.`,
    ].join('\n');
  }

  const ca = comptaState.salesGoods + comptaState.salesServices;
  const va = ca - comptaState.costGoods - comptaState.externalCharges;
  const ebe = va - comptaState.taxesDuties - comptaState.payrollTotal;
  const rcai = ebe - comptaState.depreciation + comptaState.financialNet;
  const netResult =
    rcai > 0 ? rcai * (1 - comptaState.corpTaxRate / 100) : rcai;
  const capitauxPropres =
    comptaState.shareCapital + comptaState.reservesRetained + netResult;
  const frng =
    capitauxPropres + comptaState.financialDebt - comptaState.fixedAssetsNet;
  const bfr =
    comptaState.inventoryVal +
    comptaState.receivablesClients -
    (comptaState.payablesSuppliers + comptaState.taxSocialDebt);
  const tresoNette = frng - bfr;

  const totalSubs = projectData.poles.reduce(
    (acc, p) => acc + p.subSpheres.length,
    0
  );
  const verifiedSubs = projectData.poles.reduce(
    (acc, p) => acc + p.subSpheres.filter((s) => s.status === 'verified').length,
    0
  );
  const warningSubs = projectData.poles.flatMap((p) =>
    p.subSpheres
      .filter((s) => s.status === 'warning')
      .map((s) => `${p.name} > ${s.name}`)
  );
  const emptySubs = projectData.poles.flatMap((p) =>
    p.subSpheres
      .filter((s) => s.status === 'empty')
      .map((s) => `${p.name} > ${s.name}`)
  );

  // Follow-up awareness from history
  const prevAi = [...history]
    .reverse()
    .find((m) => m.sender === 'ai' && m.id !== 'welcome');
  const isFollowUp =
    /\b(d[ée]veloppe|d[ée]taille|point\s*\d|continue|approfondis|pourquoi|et pour)\b/i.test(
      lower
    );

  // 1. Audit / gaps / project status query
  if (/\b(audit|auditer|manque|alerte|statut|avancement|maturit[ée]|status|progress|missing|gaps)\b/i.test(lower) || /(?:审计|进度|状态|缺失)/.test(question)) {
    const pct = totalSubs ? Math.round((verifiedSubs / totalSubs) * 100) : 0;
    const lines: string[] = [
      isEn ? `### Project Audit: **${projectData.title}**` : isZh ? `### 项目审计：**${projectData.title}**` : `### Audit du projet : **${projectData.title}**`,
      isEn
        ? `- **Global maturity:** \`${pct}%\` (${verifiedSubs}/${totalSubs} verified)`
        : isZh
          ? `- **整体成熟度：** \`${pct}%\` (${verifiedSubs}/${totalSubs} 已验证)`
          : `- **Maturité globale :** \`${pct}%\` (${verifiedSubs}/${totalSubs} composants validés)`,
      isEn
        ? `- **Active warnings:** ${warningSubs.length > 0 ? warningSubs.join(', ') : 'None'}`
        : isZh
          ? `- **当前告警：** ${warningSubs.length > 0 ? warningSubs.join('、') : '无异常'}`
          : `- **Alertes détectées :** ${warningSubs.length > 0 ? warningSubs.join(', ') : 'Aucune anomalie active'}`,
    ];
    if (emptySubs.length > 0) {
      lines.push(
        isEn
          ? `- **Pending files (${emptySubs.length}):** ${emptySubs.slice(0, 6).join(' · ')}`
          : isZh
            ? `- **待补充文件 (${emptySubs.length})：** ${emptySubs.slice(0, 6).join(' · ')}`
            : `- **Pièces manquantes (${emptySubs.length}) :** ${emptySubs.slice(0, 6).join(' · ')}`
      );
    }
    if (selection.poleIdx >= 0 && projectData.poles[selection.poleIdx]) {
      const p = projectData.poles[selection.poleIdx];
      lines.push(
        isEn
          ? `- **Active focus:** Pole **${p.name}** (${p.role})`
          : isZh
            ? `- **当前聚焦：** 模块 **${p.name}** (${p.role})`
            : `- **Focus actif :** Pôle **${p.name}** (${p.role})`
      );
    }
    return lines.join('\n');
  }

  // 2. Document / file content search
  if (
    /\b(fichier|fichiers|document|documents|contenu|extrait|pdf|word|excel|xlsx|pages|csv|file|files|extract)\b/i.test(
      lower
    ) || /(?:文件|文档|内容|摘要)/.test(question)
  ) {
    const filesFound = projectData.poles.flatMap((p) =>
      p.subSpheres
        .filter((s) => s.rawContent && s.rawContent.trim().length > 0)
        .map((s) => ({
          pole: p.name,
          name: s.name,
          file: s.file || s.name,
          content: s.rawContent,
        }))
    );

    if (filesFound.length === 0) {
      return isEn
        ? `No extracted file is indexed yet in **${projectData.title}**. Drop a document (.pdf, .docx, .pages, .xlsx, .xls, .csv) onto any sub-sphere to analyze it here.`
        : isZh
          ? `**${projectData.title}** 中暂无已索引文件。请向任意子球体拖入文档（.pdf, .docx, .pages, .xlsx, .xls, .csv）后再次提问。`
          : `Aucun fichier extrait n'est encore indexé dans **${projectData.title}**. Déposez un document (.pdf, .docx, .pages, .xlsx, .xls, .csv) sur une sous-sphère pour l'analyser ici.`;
    }

    const queryTokens = lower
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2);

    const blocks = filesFound.slice(0, 4).map((f) => {
      const lines = f.content
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const matching = lines.filter((l) =>
        queryTokens.some((tok) => l.toLowerCase().includes(tok))
      );
      const excerpt = (matching.length > 0 ? matching : lines)
        .slice(0, 4)
        .join('\n');
      return `**${f.file}** (${f.pole} > ${f.name} · ${f.content.length} chars)\n\`\`\`\n${excerpt.slice(0, 420)}\n\`\`\``;
    });

    return `${
      isEn
        ? `### Imported Documents Analysis (${filesFound.length})`
        : isZh
          ? `### 已导入文档分析 (${filesFound.length})`
          : `### Analyse des documents importés (${filesFound.length})`
    }\n\n${blocks.join('\n\n')}`;
  }

  // 3. Accounting / Payroll / Finance query (active when isComptaMode OR compta persona selected)
  if (
    activePersona === 'compta' ||
    /\b(compta|ebe|bfr|frng|ca|chiffre|marge|rentabilit|paie|salaire|brut|net|urssaf|tva|bilan|tr[ée]sorerie|r[ée]sultat|amortissement|accounting|ebitda|payroll|vat|cash|is)\b/i.test(
      lower
    ) ||
    /(?:财务|会计|营收|利润|工资|现金流|增值税)/.test(question)
  ) {
    if (!projectData.isComptaMode && activePersona !== 'compta') {
      return isEn
        ? `The Accounting module is currently disabled for **${projectData.title}**. You can say *"Switch to Compta mode"* or enable it in **+ Project**.`
        : isZh
          ? `当前项目 **${projectData.title}** 尚未开启会计模块。您可以直接说“开启财务模式”或在 **+ 新建项目** 中激活。`
          : `Le module comptable est actuellement désactivé pour **${projectData.title}**. Dites *« Passe en mode Compta »* ou activez-le via **+ Projet**.`;
    }
    const ebeMargin = ca > 0 ? ((ebe / ca) * 100).toFixed(1) : '0.0';
    const grossTotal =
      comptaState.baseGross +
      comptaState.overtimeHours *
        (comptaState.baseGross / 151.67) *
        (1 + comptaState.overtimeRate / 100) +
      comptaState.bonusGross +
      comptaState.benefitInKind;
    const empCotis = grossTotal * (comptaState.empContribRate / 100);
    const patCotis = grossTotal * (comptaState.employerContribRate / 100);
    const netBeforeTax = grossTotal - empCotis;
    const netPaid = netBeforeTax * (1 - comptaState.pasRate / 100);
    const vatCollected = comptaState.vatSalesHT * (comptaState.vatSalesRate / 100);
    const vatDeductible = comptaState.vatPurchasesHT * (comptaState.vatPurchasesRate / 100);
    const vatNet = vatCollected - vatDeductible - comptaState.vatCreditPrev;

    return [
      `### Compta OS — **${comptaState.companyName}** (${comptaState.fiscalYear})`,
      isEn
        ? `- **Revenue:** \`${fmtMoney(ca, comptaState.currency)}\` · **Value Added:** \`${fmtMoney(va, comptaState.currency)}\``
        : isZh
          ? `- **营业收入：** \`${fmtMoney(ca, comptaState.currency)}\` · **增加值：** \`${fmtMoney(va, comptaState.currency)}\``
          : `- **Chiffre d'affaires :** \`${fmtMoney(ca, comptaState.currency)}\` · **Valeur Ajoutée :** \`${fmtMoney(va, comptaState.currency)}\``,
      isEn
        ? `- **EBITDA (EBE):** \`${fmtMoney(ebe, comptaState.currency)}\` (Margin: \`${ebeMargin}%\`) · **Net Income:** \`${fmtMoney(netResult, comptaState.currency)}\``
        : isZh
          ? `- **息税折旧摊销前利润 (EBE)：** \`${fmtMoney(ebe, comptaState.currency)}\` (利润率：\`${ebeMargin}%\`) · **净利润：** \`${fmtMoney(netResult, comptaState.currency)}\``
          : `- **EBE :** \`${fmtMoney(ebe, comptaState.currency)}\` (Taux de marge : \`${ebeMargin}%\`) · **Résultat Net :** \`${fmtMoney(netResult, comptaState.currency)}\``,
      isEn
        ? `- **Balance sheet equilibrium:** Working Capital (FRNG) = \`${fmtMoney(frng, comptaState.currency)}\` · BFR = \`${fmtMoney(bfr, comptaState.currency)}\` · Net Cash = \`${fmtMoney(tresoNette, comptaState.currency)}\``
        : isZh
          ? `- **资产负债平衡：** 营运资金 (FRNG) = \`${fmtMoney(frng, comptaState.currency)}\` · BFR = \`${fmtMoney(bfr, comptaState.currency)}\` · 净现金 = \`${fmtMoney(tresoNette, comptaState.currency)}\``
          : `- **Équilibre financier :** FRNG = \`${fmtMoney(frng, comptaState.currency)}\` · BFR = \`${fmtMoney(bfr, comptaState.currency)}\` · Trésorerie Nette = \`${fmtMoney(tresoNette, comptaState.currency)}\``,
      isEn
        ? `- **Payroll (${comptaState.empName}):** Gross \`${fmtMoney(grossTotal, comptaState.currency)}\` · Net Paid \`${fmtMoney(netPaid, comptaState.currency)}\` · Employer Total \`${fmtMoney(grossTotal + patCotis, comptaState.currency)}\``
        : isZh
          ? `- **工资单 (${comptaState.empName})：** 应发 \`${fmtMoney(grossTotal, comptaState.currency)}\` · 实发 \`${fmtMoney(netPaid, comptaState.currency)}\` · 企业总用工成本 \`${fmtMoney(grossTotal + patCotis, comptaState.currency)}\``
          : `- **Paie (${comptaState.empName}) :** Brut \`${fmtMoney(grossTotal, comptaState.currency)}\` · Net payé \`${fmtMoney(netPaid, comptaState.currency)}\` · Coût employeur \`${fmtMoney(grossTotal + patCotis, comptaState.currency)}\``,
      isEn
        ? `- **VAT Position:** Collected \`${fmtMoney(vatCollected, comptaState.currency)}\` − Deductible \`${fmtMoney(vatDeductible, comptaState.currency)}\` ⇒ Net \`${fmtMoney(vatNet, comptaState.currency)}\``
        : isZh
          ? `- **增值税头寸：** 销项 \`${fmtMoney(vatCollected, comptaState.currency)}\` − 进项 \`${fmtMoney(vatDeductible, comptaState.currency)}\` ⇒ 净额 \`${fmtMoney(vatNet, comptaState.currency)}\``
          : `- **TVA :** Collectée \`${fmtMoney(vatCollected, comptaState.currency)}\` − Déductible \`${fmtMoney(vatDeductible, comptaState.currency)}\` ⇒ Solde \`${fmtMoney(vatNet, comptaState.currency)}\``,
    ].join('\n');
  }

  // 4. Strategy / Ideas / Next steps / Project synthesis
  if (
    /\b(strat[ée]gie|id[ée]e|recommandation|priorit[ée]|prochaine|suite|synth[èe]se|structurer|strategy|next|recommend|summary)\b/i.test(
      lower
    ) || /(?:策略|建议|下一步|总结)/.test(question)
  ) {
    if (projectData.poles.length === 0) {
      return [
        isEn ? `### Summary & Next Steps — **${projectData.title}**` : isZh ? `### 概要与下一步 — **${projectData.title}**` : `### Synthèse & Prochaines étapes — **${projectData.title}**`,
        isEn
          ? `1. **Create your first planet:** Ask me *"Create 4 planets for this project"* or use the right panel.`
          : isZh
            ? `1. **创建您的第一个行星模块：** 可直接输入“创建 4 个行星模块”或在右侧面板操作。`
            : `1. **Créer vos premières planètes :** Demandez-moi *« Crée 4 planètes pour ce projet »* ou utilisez le panneau de droite.`,
        isEn
          ? `2. **Or import a document:** Open **+ Project** to parse a PDF, Word, Pages or Excel file.`
          : isZh
            ? `2. **或导入文档：** 打开 **+ 新建项目** 解析 PDF、Word、Pages 或 Excel。`
            : `2. **Ou importer un document :** Ouvrez **+ Projet** pour analyser un PDF, Word, Pages ou Excel.`,
      ].join('\n');
    }
    const lines = [
      isEn ? `### Strategy & Next Steps — **${projectData.title}**` : isZh ? `### 策略与下一步 — **${projectData.title}**` : `### Synthèse & Prochaines étapes pour **${projectData.title}**`,
      isEn
        ? `1. **Complete pending items:** ${emptySubs.length > 0 ? `${emptySubs.slice(0, 3).join(', ')} await documents.` : 'All components are documented.'}`
        : isZh
          ? `1. **完善待补齐组件：** ${emptySubs.length > 0 ? `${emptySubs.slice(0, 3).join('、')} 待补充资料。` : '所有组件均已记录。'}`
          : `1. **Compléter les composants en attente :** ${emptySubs.length > 0 ? `${emptySubs.slice(0, 3).join(', ')} restent à documenter.` : 'Tous les composants sont documentés.'}`,
      isEn
        ? `2. **Current structure (${projectData.poles.length} poles):** ${projectData.poles.map((p) => p.name).join(' · ')}.`
        : isZh
          ? `2. **当前结构（${projectData.poles.length} 个模块）：** ${projectData.poles.map((p) => p.name).join(' · ')}。`
          : `2. **Structuration actuelle (${projectData.poles.length} pôles) :** ${projectData.poles.map((p) => p.name).join(' · ')}.`,
      projectData.isComptaMode
        ? `3. **Compta OS:** EBE = \`${fmtMoney(ebe, comptaState.currency)}\` · Net Cash = \`${fmtMoney(tresoNette, comptaState.currency)}\`.`
        : isEn
          ? `3. **Export deliverable:** Open **Studio Doc** in the header to generate your final report.`
          : isZh
            ? `3. **导出报告：** 打开顶部栏的 **Studio Doc** 生成最终文档。`
            : `3. **Exporter votre livrable :** Ouvrez le **Studio Doc** dans la barre supérieure pour mettre en page votre rapport final.`,
    ];
    if (isFollowUp && prevAi) {
      lines.push(
        isEn
          ? `\n*Tip: you can select any sub-sphere to upload Excel, PDF or Word files.*`
          : isZh
            ? `\n*提示：点击任意子球体即可上传 Excel、PDF 或 Word 文件。*`
            : `\n*En complément de l'échange précédent, vous pouvez sélectionner n'importe quelle sous-sphère pour y déposer vos pièces Excel, PDF ou Word.*`
      );
    }
    return lines.join('\n');
  }

  // 5. Generic search across project & files
  const queryWords = lower
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const matchedLines: string[] = [];
  for (const p of projectData.poles) {
    for (const s of p.subSpheres) {
      if (s.rawContent) {
        for (const l of s.rawContent.split(/\r?\n/)) {
          if (queryWords.some((w) => l.toLowerCase().includes(w))) {
            matchedLines.push(`• [${s.file || s.name}] ${l.trim().slice(0, 180)}`);
          }
        }
      }
    }
  }

  if (matchedLines.length > 0) {
    return `${
      isEn
        ? '### Matches found in your project files'
        : isZh
          ? '### 在项目文件中找到的匹配项'
          : '### Correspondances trouvées dans votre dossier'
    }\n${matchedLines.slice(0, 6).join('\n')}`;
  }

  return [
    isEn ? `### Workspace Status: **${projectData.title}**` : isZh ? `### 项目状态：**${projectData.title}**` : `### État du dossier **${projectData.title}**`,
    projectData.poles.length > 0
      ? `${isEn ? '- **Active poles' : isZh ? '- **当前模块' : '- **Pôles actifs'} (${projectData.poles.length}) :** ${projectData.poles.map((p) => p.name).join(' · ')}`
      : isEn
        ? `- **Architecture:** Empty universe (0 planets in orbit).`
        : isZh
          ? `- **架构状态：** 空白宇宙（当前 0 个轨道行星）。`
          : `- **Architecture :** Univers vierge (0 planète en orbite).`,
    isEn
      ? `- **Progress:** ${verifiedSubs}/${totalSubs} verified`
      : isZh
        ? `- **完成进度：** ${verifiedSubs}/${totalSubs} 已验证`
        : `- **Progression :** ${verifiedSubs}/${totalSubs} pièces validées${
            projectData.isComptaMode
              ? ` · **Trésorerie Nette :** \`${fmtMoney(tresoNette, comptaState.currency)}\``
              : ''
          }`,
    isEn
      ? `- Ask me to act on the universe (*"Create 4 planets"*), compute math (*"Calculate pi^2"*), or inspect your files.`
      : isZh
        ? `- 您可以让我直接操作项目（“创建 4 个模块”）、进行科学计算（“计算 pi^2”）或审计已上传文件。`
        : `- Demandez-moi d'agir sur l'univers (*« Crée 4 planètes »*), de calculer (*« Calculer π² »*), ou d'analyser vos fichiers.`,
  ].join('\n');
}

function extractInlineSeriesFromPrompt(question: string): NumericSeries[] {
  const labeled = extractNumericSeriesFromText(question, 'Prompt');
  if (labeled.length > 0) return labeled;

  // Also detect anonymous bracketed arrays: "[1, 2, 3, ...]"
  const bracketMatches = [...question.matchAll(/\[([^\]]+)\]/g)];
  const out: NumericSeries[] = [];
  bracketMatches.forEach((m, idx) => {
    const nums = m[1]
      .split(/[\s,;]+/)
      .map((t) => parseNumericToken(t))
      .filter((v): v is number => v !== null);
    if (nums.length >= 4) {
      out.push({
        id: `prompt_vec_${idx}`,
        name: out.length === 0 ? 'Y' : `X${out.length}`,
        source: 'Prompt',
        values: nums,
      });
    }
  });
  return out;
}

function tryRunEconometricsQuery(
  question: string,
  projectData: ProjectData,
  lang: LangCode
): string | null {
  const lower = question.toLowerCase();
  const wantsAdf =
    /\b(adf|dickey[- ]?fuller|racine\s*unitaire|unit\s*root|stationnar)\b/i.test(lower);
  const wantsGranger = /\b(granger|causalit)\b/i.test(lower);
  const wantsArdl = /\b(ardl|coint[ée]gr|bounds\s*test)\b/i.test(lower);

  if (!wantsAdf && !wantsGranger && !wantsArdl) return null;

  const promptSeries = extractInlineSeriesFromPrompt(question);
  const projectSeries = extractNumericSeriesFromProject(projectData);
  const pool = promptSeries.length > 0 ? promptSeries : projectSeries;

  const isEn = lang === 'en';
  const isZh = lang === 'zh';

  if (pool.length === 0) {
    return isEn
      ? `### Econometrics Engine (OLS)\nNo numeric series found in the prompt or imported project files. Import a \`.csv\` / \`.xlsx\` file onto a sub-sphere or provide vectors like \`Y=[10,12,15,...]\` (minimum 8 observations for ADF, 10+ for Granger/ARDL).`
      : isZh
        ? `### 计量经济引擎 (真实 OLS)\n未在问题或导入的项目文件中检测到数值序列。请先向子球体导入 \`.csv\` / \`.xlsx\` 文件，或在提问中附带序列（如 \`Y=[10,12,15,...]\`，ADF 至少需 8 个观测值，Granger/ARDL 至少需 10 个观测值）。`
        : `### Moteur Économétrique (OLS Réel)\nAucune série numérique trouvée dans votre question ni dans les pièces du projet. Importez un fichier \`.csv\` / \`.xlsx\` dans une sous-sphère ou fournissez vos vecteurs (ex. \`Y=[10, 12, 15, ...]\`, min. 8 obs. pour ADF et 10+ pour Granger/ARDL).`;
  }

  const lines: string[] = [];

  if (wantsAdf) {
    lines.push(
      isEn
        ? '### Augmented Dickey-Fuller (ADF) Unit-Root Test'
        : isZh
          ? '### ADF 单位根平稳性检验 (MacKinnon 临界值)'
          : '### Test ADF (Augmented Dickey-Fuller · MacKinnon)'
    );
    for (const s of pool.slice(0, 4)) {
      const r = runAdfTest(s.values, { name: s.name, trend: 'c' });
      if (!r.ok) {
        lines.push(`- **${s.name}** : ⚠️ ${r.error}`);
      } else {
        lines.push(
          `- **${r.seriesName}** ($N_{eff}=${r.nEffective}$, lag=${r.lag}, const) : $\\tau=${r.statistic.toFixed(4)}$, CV 5%=\`${r.criticalValues.p5.toFixed(3)}\`, p≈\`${r.pValueApprox.toFixed(4)}\` ⇒ **${r.integrationOrder}**`
        );
      }
    }
  }

  if (wantsGranger) {
    lines.push(
      isEn
        ? '### Bivariate Granger Causality Test'
        : isZh
          ? '### 格兰杰因果检验 (F 统计量)'
          : '### Test de Causalité de Granger (Wald F)'
    );
    if (pool.length < 2) {
      lines.push(
        isEn
          ? '- ⚠️ At least 2 distinct numeric series (X and Y) are required for Granger causality.'
          : isZh
            ? '- ⚠️ 格兰杰因果检验至少需要两个不同的数值序列 (X 与 Y)。'
            : '- ⚠️ Au moins 2 séries numériques distinctes (X et Y) sont requises pour le test de Granger.'
      );
    } else {
      const bi = runBidirectionalGrangerTest(pool[0].values, pool[1].values, {
        xName: pool[0].name,
        yName: pool[1].name,
        lag: 2,
      });
      for (const dir of [bi.xToY, bi.yToX]) {
        if (!dir.ok) {
          lines.push(`- **${dir.causeName} → ${dir.effectName}** : ⚠️ ${dir.error}`);
        } else {
          lines.push(
            `- **${dir.causeName} → ${dir.effectName}** (lag=${dir.lag}) : \`F(${dir.df1},${dir.df2})=${dir.fStat.toFixed(4)}\`, \`p=${dir.pValue.toFixed(4)}\` ⇒ **${
              dir.causalityAt5
                ? isEn
                  ? 'Causal at 5% (Reject H0)'
                  : isZh
                    ? '5% 水平存在显著因果 (拒绝 H0)'
                    : 'Causalité significative à 5% (Rejet H0)'
                : isEn
                  ? 'Not significant at 5%'
                  : isZh
                    ? '5% 水平不显著'
                    : 'Non significatif à 5%'
            }**`
          );
        }
      }
    }
  }

  if (wantsArdl) {
    const pqMatch = question.match(/ardl\s*\(\s*(\d)\s*,\s*(\d)\s*\)/i);
    const p = pqMatch ? Math.max(1, Number(pqMatch[1])) : 1;
    const q = pqMatch ? Math.max(0, Number(pqMatch[2])) : 1;
    lines.push(`### Estimation ARDL(${p}, ${q}) & Bounds Test`);
    if (pool.length < 2) {
      lines.push(
        isEn
          ? '- ⚠️ At least 2 distinct numeric series (Y and X) are required for ARDL.'
          : isZh
            ? '- ⚠️ ARDL 估计至少需要因变量 Y 与自变量 X 两个序列。'
            : '- ⚠️ Au moins 2 séries distinctes (Y et X) sont nécessaires pour estimer ARDL.'
      );
    } else {
      const res = runArdlEstimation(
        pool[0].values,
        pool.slice(1, 3).map((s) => ({ name: s.name, values: s.values })),
        { yName: pool[0].name, p, q }
      );
      if (!res.ok || !res.ols) {
        lines.push(`- ⚠️ ${res.error}`);
      } else {
        lines.push(
          `- **${res.yName} ~ ${res.xNames.join(' + ')}** ($N_{eff}=${res.nEffective}$) : \`R²=${res.ols.r2.toFixed(4)}\` · \`Adj.R²=${res.ols.adjR2.toFixed(4)}\` · \`AIC=${res.ols.aic.toFixed(2)}\` · \`DW=${res.ols.durbinWatson.toFixed(3)}\``
        );
        lines.push(
          `- **ECT ($\\lambda$)** : \`${res.speedOfAdjustment?.toFixed(4)}\` · **Long-run**: ${res.longRunMultipliers
            .map((m) => `${m.name}: ${Number.isFinite(m.multiplier) ? m.multiplier.toFixed(4) : '∞'}`)
            .join(', ')}`
        );
        if (res.boundsFStat !== undefined && res.boundsCritical5) {
          lines.push(
            `- **Pesaran Bounds F-stat** : \`${res.boundsFStat.toFixed(4)}\` (5% [I(0)=${res.boundsCritical5.i0}, I(1)=${res.boundsCritical5.i1}]) ⇒ **${res.cointegrationStatus}**`
          );
        }
        if (res.warnings.length > 0) {
          lines.push(`- *Notes:* ${res.warnings.join(' ')}`);
        }
      }
    }
  }

  return lines.join('\n');
}

export async function runAutonomousCopilot(
  question: string,
  projectData: ProjectData,
  comptaState: ComptaState,
  selection: SelectionState,
  history: CopilotMessage[],
  lang: LangCode = 'fr',
  persona?: CopilotPersonaId
): Promise<AutonomousReply> {
  // Stage 0: Direct App / Universe Actions
  const actionRes = detectAutonomousActions(question, projectData, selection, lang);
  if (actionRes) {
    return {
      stage: 'action',
      text: actionRes.text,
      actions: actionRes.actions,
    };
  }

  // Stage 0.5: Natural Conversational & Identity Intent (before Wikipedia!)
  const chatRes = detectConversationalIntent(question, projectData, lang, persona);
  if (chatRes) {
    return {
      stage: 'chat',
      text: chatRes.text,
      suggestWebGpu: chatRes.suggestWebGpu,
    };
  }

  // Stage A0: Real Econometric Engine (ADF / Granger / ARDL)
  const econText = tryRunEconometricsQuery(question, projectData, lang);
  if (econText) {
    return {
      stage: 'math',
      text: econText,
    };
  }

  // Stage A: Math & Scientific Engine
  const mathRes = evalMathExpression(question);
  if (mathRes) {
    return {
      stage: 'math',
      text: [
        lang === 'en'
          ? '### Scientific Calculation'
          : lang === 'zh'
            ? '### 科学计算'
            : '### Calcul Scientifique',
        `- **${lang === 'en' ? 'Expression' : lang === 'zh' ? '表达式' : 'Expression interprétée'} :** \`${mathRes.expression}\``,
        `- **${lang === 'en' ? 'Exact result' : lang === 'zh' ? '精确结果' : 'Résultat exact'} :** **\`${mathRes.result}\`**`,
        `- ${mathRes.explanation}`,
      ].join('\n'),
    };
  }

  // Stage B: Live Wikipedia Search (reformulated cleanly, only for factual queries)
  const wikiTopic = extractWikiTopic(question);
  if (wikiTopic) {
    try {
      const primaryLang = lang === 'zh' ? 'zh' : lang === 'en' ? 'en' : 'fr';
      const primaryRes = await queryWikipediaLang(primaryLang, wikiTopic);
      const res =
        primaryRes ||
        (primaryLang !== 'en' ? await queryWikipediaLang('en', wikiTopic) : null);
      if (res) {
        return {
          stage: 'wiki',
          text: reformulateWikipediaExtract(res.title, res.extract, res.url, lang),
        };
      }
    } catch {
      // Fall through cleanly to project context analyzer if network/Wikipedia unavailable
    }
  }

  // Stage C: Project, Files & Compta Context Analyzer (persona-aware)
  const summary = getActiveAiEngineSummary(lang);
  return {
    stage: 'project',
    suggestWebGpu: !isWebLlmReady() && summary.statusColor === 'amber',
    text: analyzeProjectLocally(
      question,
      projectData,
      comptaState,
      selection,
      history,
      lang,
      persona
    ),
  };
}
