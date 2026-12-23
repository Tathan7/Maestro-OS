import 'dotenv/config';
import express from 'express';
import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const cliPort = Number(process.argv[idx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  return Number(process.env.PORT || 3000);
}

const PORT = resolvePort();
const isProduction = process.env.NODE_ENV === 'production';

const LINKS_STORE_FILE = path.join('/tmp', 'maestro_studio_links.json');

interface StudioLinkSnapshot {
  id: string;
  updatedAt: string;
  projectData: unknown;
  comptaState: unknown;
  docConfig?: unknown;
}

const studioLinks = new Map<string, StudioLinkSnapshot>();

function loadStudioLinks() {
  try {
    if (fs.existsSync(LINKS_STORE_FILE)) {
      const raw = fs.readFileSync(LINKS_STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StudioLinkSnapshot[];
      if (Array.isArray(parsed)) {
        parsed.forEach((item) => {
          if (item && typeof item.id === 'string') {
            studioLinks.set(item.id, item);
          }
        });
      }
    }
  } catch {
    // Ignore corrupt cache file on boot
  }
}

function saveStudioLinks() {
  try {
    const arr = Array.from(studioLinks.values()).slice(-100);
    fs.writeFileSync(LINKS_STORE_FILE, JSON.stringify(arr), 'utf-8');
  } catch {
    // Ignore disk write failure
  }
}

loadStudioLinks();

type ServerAiProvider =
  | 'gemini'
  | 'groq'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'mistral'
  | 'openrouter';

interface ResolvedAiProvider {
  provider: ServerAiProvider;
  model: string;
  apiKey: string;
  temperature: number;
}

const DEFAULT_PROVIDER_MODELS: Record<ServerAiProvider, string> = {
  gemini: 'gemini-4-hydrogen',
  groq: 'openai/gpt-oss-120b',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-7-sonnet-latest',
  deepseek: 'deepseek-chat',
  mistral: 'mistral-large-latest',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
};

function sanitizeServerApiKey(raw: string): string {
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

function getServerGeminiFallbackSpec(temperature: number): ResolvedAiProvider | null {
  const envKey = sanitizeServerApiKey(process.env.GEMINI_API_KEY || '');
  if (!envKey || envKey === 'MY_GEMINI_API_KEY') return null;
  return {
    provider: 'gemini',
    model: DEFAULT_PROVIDER_MODELS.gemini,
    apiKey: envKey,
    temperature,
  };
}

function resolveAiProvider(req: express.Request): ResolvedAiProvider {
  const rawProvider = String(req.header('x-maestro-ai-provider') || 'gemini')
    .trim()
    .toLowerCase();
  const provider: ServerAiProvider =
    rawProvider === 'groq' ||
    rawProvider === 'openai' ||
    rawProvider === 'anthropic' ||
    rawProvider === 'deepseek' ||
    rawProvider === 'mistral' ||
    rawProvider === 'openrouter'
      ? rawProvider
      : 'gemini';

  const rawModel = String(req.header('x-maestro-ai-model') || '').trim();
  const model = rawModel || DEFAULT_PROVIDER_MODELS[provider];
  const headerKey = sanitizeServerApiKey(String(req.header('x-maestro-ai-key') || ''));
  const rawTemp = Number(req.header('x-maestro-ai-temperature'));
  const temperature = Number.isFinite(rawTemp)
    ? Math.max(0, Math.min(1.5, rawTemp))
    : 0.35;

  if (provider === 'gemini') {
    const envKey = sanitizeServerApiKey(process.env.GEMINI_API_KEY || '');
    const apiKey = headerKey || envKey;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      throw new Error('MISSING_API_KEY');
    }
    return { provider, model, apiKey, temperature };
  }

  if (!headerKey) {
    throw new Error('MISSING_API_KEY');
  }
  return { provider, model, apiKey: headerKey, temperature };
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateJsonWithProvider<T>(
  spec: ResolvedAiProvider,
  opts: {
    prompt: string;
    systemInstruction?: string;
    responseSchema?: Record<string, unknown>;
  }
): Promise<T> {
  if (spec.provider === 'gemini') {
    const ai = createGeminiClient(spec.apiKey);
    const response = await ai.models.generateContent({
      model: spec.model,
      contents: opts.prompt,
      config: {
        ...(opts.systemInstruction ? { systemInstruction: opts.systemInstruction } : {}),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        ...(opts.responseSchema ? { responseSchema: opts.responseSchema } : {}),
      },
    });
    const rawJson = (response.text ?? '').trim();
    if (!rawJson) {
      throw new Error('INVALID_JSON: empty response');
    }
    const parsed = safeJsonParse<T>(rawJson);
    if (!parsed.ok) {
      throw new Error('INVALID_JSON: malformed Gemini JSON');
    }
    return parsed.data;
  }

  const jsonGuard =
    (opts.systemInstruction ? opts.systemInstruction + '\n\n' : '') +
    'CRITICAL: Return ONLY valid RFC-8259 JSON matching the requested fields. No markdown fences, no commentary outside JSON.';

  if (spec.provider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': spec.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: spec.model,
        max_tokens: 4096,
        temperature: Math.min(1, spec.temperature),
        system: jsonGuard,
        messages: [{ role: 'user', content: opts.prompt }],
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Anthropic HTTP ${resp.status}: ${errText.slice(0, 240)}`);
    }
    const body = (await resp.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = (body.content || [])
      .map((c) => c.text || '')
      .join('')
      .trim();
    const parsed = safeJsonParse<T>(text);
    if (!parsed.ok) throw new Error('INVALID_JSON: malformed Anthropic JSON');
    return parsed.data;
  }

  const endpointMap: Record<
    'groq' | 'openai' | 'deepseek' | 'mistral' | 'openrouter',
    string
  > = {
    groq: 'https://api.groq.com/openai/v1/chat/completions',
    openai: 'https://api.openai.com/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/chat/completions',
    mistral: 'https://api.mistral.ai/v1/chat/completions',
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  };

  const supportsJsonObject =
    !/o3|reasoner/i.test(spec.model) && spec.provider !== 'openrouter';
  const resp = await fetch(endpointMap[spec.provider], {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${spec.apiKey}`,
      ...(spec.provider === 'openrouter'
        ? { 'HTTP-Referer': 'https://maestro-os.local', 'X-Title': 'MAESTRO OS' }
        : {}),
    },
    body: JSON.stringify({
      model: spec.model,
      messages: [
        { role: 'system', content: jsonGuard },
        { role: 'user', content: opts.prompt },
      ],
      ...(supportsJsonObject ? { response_format: { type: 'json_object' } } : {}),
      temperature: spec.temperature,
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`${spec.provider} HTTP ${resp.status}: ${errText.slice(0, 240)}`);
  }
  const body = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = (body.choices?.[0]?.message?.content || '').trim();
  const parsed = safeJsonParse<T>(text);
  if (!parsed.ok) throw new Error(`INVALID_JSON: malformed ${spec.provider} JSON`);
  return parsed.data;
}

async function generateJsonWithFallback<T>(
  spec: ResolvedAiProvider,
  opts: {
    prompt: string;
    systemInstruction?: string;
    responseSchema?: Record<string, unknown>;
  }
): Promise<T> {
  try {
    return await generateJsonWithProvider<T>(spec, opts);
  } catch (err) {
    const classified = classifyGeminiError(err);
    const geminiFallback = getServerGeminiFallbackSpec(spec.temperature);
    const canFallbackToServerGemini =
      geminiFallback !== null &&
      (classified.errorCode === 'AUTH_INVALID' || classified.errorCode === 'QUOTA_EXCEEDED') &&
      (spec.provider !== 'gemini' || spec.apiKey !== geminiFallback.apiKey);

    if (canFallbackToServerGemini) {
      console.warn(
        `[AI Fallback] ${spec.provider} (${classified.errorCode}) -> bascule vers Gemini serveur.`
      );
      return await generateJsonWithProvider<T>(geminiFallback, opts);
    }
    throw err;
  }
}

async function streamChatWithProvider(
  spec: ResolvedAiProvider,
  opts: {
    systemInstruction: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    message: string;
    maxTokens?: number;
    onChunk: (chunk: string) => void;
  }
): Promise<number> {
  if (spec.provider === 'gemini') {
    const ai = createGeminiClient(spec.apiKey);
    const chat = ai.chats.create({
      model: spec.model,
      history: opts.history.map((m) => ({
        role: m.role === 'user' ? ('user' as const) : ('model' as const),
        parts: [{ text: m.text }],
      })),
      config: {
        systemInstruction: opts.systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        ...(opts.maxTokens ? { maxOutputTokens: opts.maxTokens } : {}),
      },
    });
    const stream = await chat.sendMessageStream({ message: opts.message });
    let totalLength = 0;
    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) {
        totalLength += text.length;
        opts.onChunk(text);
      }
    }
    return totalLength;
  }

  if (spec.provider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': spec.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: spec.model,
        max_tokens: opts.maxTokens ?? 4096,
        stream: true,
        system: opts.systemInstruction,
        messages: [
          ...opts.history.map((m) => ({
            role: m.role,
            content: m.text,
          })),
          { role: 'user', content: opts.message },
        ],
      }),
    });
    if (!resp.ok || !resp.body) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Anthropic HTTP ${resp.status}: ${errText.slice(0, 240)}`);
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let totalLength = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(dataStr) as {
            type?: string;
            delta?: { type?: string; text?: string };
          };
          const piece = parsed.delta?.text;
          if (piece) {
            totalLength += piece.length;
            opts.onChunk(piece);
          }
        } catch {
          // Ignore partial SSE chunk
        }
      }
    }
    return totalLength;
  }

  const endpointMap: Record<
    'groq' | 'openai' | 'deepseek' | 'mistral' | 'openrouter',
    string
  > = {
    groq: 'https://api.groq.com/openai/v1/chat/completions',
    openai: 'https://api.openai.com/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/chat/completions',
    mistral: 'https://api.mistral.ai/v1/chat/completions',
    openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  };

  const resp = await fetch(endpointMap[spec.provider], {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${spec.apiKey}`,
      ...(spec.provider === 'openrouter'
        ? { 'HTTP-Referer': 'https://maestro-os.local', 'X-Title': 'MAESTRO OS' }
        : {}),
    },
    body: JSON.stringify({
      model: spec.model,
      stream: true,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      messages: [
        { role: 'system', content: opts.systemInstruction },
        ...opts.history.map((m) => ({
          role: m.role,
          content: m.text,
        })),
        { role: 'user', content: opts.message },
      ],
    }),
  });
  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`${spec.provider} HTTP ${resp.status}: ${errText.slice(0, 240)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let totalLength = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const piece = parsed.choices?.[0]?.delta?.content;
        if (piece) {
          totalLength += piece.length;
          opts.onChunk(piece);
        }
      } catch {
        // Ignore partial SSE chunk
      }
    }
  }
  return totalLength;
}

async function streamChatWithFallback(
  spec: ResolvedAiProvider,
  opts: {
    systemInstruction: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    message: string;
    onChunk: (chunk: string) => void;
  }
): Promise<number> {
  let sentAnyChunk = false;
  try {
    return await streamChatWithProvider(spec, {
      ...opts,
      onChunk: (chunk) => {
        sentAnyChunk = true;
        opts.onChunk(chunk);
      },
    });
  } catch (err) {
    const classified = classifyGeminiError(err);
    const geminiFallback = getServerGeminiFallbackSpec(spec.temperature);
    const canFallbackToServerGemini =
      !sentAnyChunk &&
      geminiFallback !== null &&
      (classified.errorCode === 'AUTH_INVALID' || classified.errorCode === 'QUOTA_EXCEEDED') &&
      (spec.provider !== 'gemini' || spec.apiKey !== geminiFallback.apiKey);

    if (canFallbackToServerGemini) {
      console.warn(
        `[AI Stream Fallback] ${spec.provider} (${classified.errorCode}) -> bascule vers Gemini serveur.`
      );
      return await streamChatWithProvider(geminiFallback, opts);
    }
    throw err;
  }
}

function resolveTargetLanguage(lang?: unknown): string {
  if (lang === 'en') return 'English';
  if (lang === 'zh') return '简体中文 (Simplified Chinese)';
  return 'Français';
}

function safeJsonParse<T = unknown>(
  rawText: string
): { ok: true; data: T } | { ok: false; error: string } {
  const clean = (rawText || '').replace(/^\uFEFF/, '').trim();
  if (!clean) return { ok: false, error: 'Empty model output' };

  const candidates: string[] = [clean];
  const fenceRegex = /```(?:json|maestro-action|javascript|js)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(clean)) !== null) {
    if (match[1]?.trim()) candidates.push(match[1].trim());
  }

  const startObj = clean.indexOf('{');
  const startArr = clean.indexOf('[');
  const start =
    startObj !== -1 && startArr !== -1
      ? Math.min(startObj, startArr)
      : Math.max(startObj, startArr);
  if (start !== -1) {
    const openChar = clean[start];
    const closeChar = openChar === '{' ? '}' : ']';
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < clean.length; i += 1) {
      const ch = clean[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        continue;
      }
      if (ch === openChar) depth += 1;
      else if (ch === closeChar) {
        depth -= 1;
        if (depth === 0) {
          candidates.push(clean.slice(start, i + 1));
          break;
        }
      }
    }
  }

  for (const cand of candidates) {
    try {
      return { ok: true, data: JSON.parse(cand) as T };
    } catch {
      const noTrailing = cand.replace(/,\s*([}\]])/g, '$1');
      try {
        return { ok: true, data: JSON.parse(noTrailing) as T };
      } catch {
        // Continue trying next candidate
      }
    }
  }

  return { ok: false, error: 'INVALID_JSON' };
}

function classifyGeminiError(err: unknown): {
  status: number;
  errorCode: 'QUOTA_EXCEEDED' | 'AUTH_INVALID' | 'NETWORK' | 'INVALID_JSON' | 'SERVER';
  message: string;
} {
  const message = err instanceof Error ? err.message : String(err || 'Unknown error');
  const lower = message.toLowerCase();
  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('insufficient balance')
  ) {
    return { status: 429, errorCode: 'QUOTA_EXCEEDED', message };
  }
  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('authentication_error') ||
    lower.includes('authentication fails') ||
    lower.includes('invalid_api_key') ||
    lower.includes('incorrect api key') ||
    lower.includes('unauthorized') ||
    lower.includes('api_key') ||
    lower.includes('api key') ||
    lower.includes('permission_denied')
  ) {
    return { status: 403, errorCode: 'AUTH_INVALID', message };
  }
  if (
    lower.includes('fetch') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('econn')
  ) {
    return { status: 503, errorCode: 'NETWORK', message };
  }
  if (lower.includes('json')) {
    return { status: 502, errorCode: 'INVALID_JSON', message };
  }
  return { status: 502, errorCode: 'SERVER', message };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // =========================================================
  // COPILOTE IA STREAMING (MULTI-FOURNISSEURS PERSONNALISÉ)
  // =========================================================
  app.post('/api/copilot', async (req, res) => {
    const {
      question,
      projectContext,
      learningMemoryContext,
      history,
      lang,
      persona,
    } = req.body ?? {};
    if (!question || typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'La question est requise.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({
        available: false,
        reason: 'MISSING_API_KEY',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const chatHistory = Array.isArray(history)
        ? history
            .filter(
              (m: { sender?: string; text?: string }) =>
                (m.sender === 'user' || m.sender === 'ai') &&
                typeof m.text === 'string' &&
                m.text.trim().length > 0
            )
            .slice(-12)
            .map((m: { sender: string; text: string }) => ({
              role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
              text: m.text,
            }))
        : [];

      const activePersona: 'nu' | 'project' | 'compta' | 'study' =
        persona === 'study' || persona === 'compta' || persona === 'project' || persona === 'nu'
          ? persona
          : 'nu';

      const personaDirectiveMap: Record<'nu' | 'project' | 'compta' | 'study', string> = {
        study:
          "PERSONA ACTIF — TUTEUR ÉTUDIANT SOCRATIQUE (VIOLET) : Adopte le rôle d'un professeur particulier bienveillant et exigeant. Explique simplement avec exemples concrets, analogies, moyens mnémotechniques et mini-quiz ciblés en priorité sur les lacunes de la mémoire adaptative.",
        compta:
          "PERSONA ACTIF — EXPERT-COMPTABLE SENIOR & DAF (VERT) : Analyse avec rigueur comptable et fiscale (PCG, SIG, EBE, FRNG, BFR, Trésorerie, Paie, URSSAF, TVA, IS, amortissements). Appuie chaque réponse sur les chiffres réels COMPTA OS fournis dans le contexte.",
        project:
          "PERSONA ACTIF — CHEF DE PROJET & AUDITEUR OPÉRATIONNEL (ROUGE) : Concentre-toi sur l'avancement des pôles, les pièces manquantes, les alertes d'audit, la priorisation des actions, l'atténuation des risques et les commandes d'architecture 3D.",
        nu:
          "PERSONA ACTIF — COPILOTE GÉNÉRALISTE UNIVERSEL (BLANC) : Réponds avec polyvalence sur tous les domaines (mathématiques, sciences, code, écriture, culture générale, structuration d'idées neuves) et aide l'utilisateur à démarrer rapidement.",
      };

      const systemInstruction = [
        "Tu es une intelligence artificielle caméléon de très haut niveau, intégrée à MAESTRO OS.",
        personaDirectiveMap[activePersona],
        `LANGUE OBLIGATOIRE DE RÉPONSE : Réponds intégralement en ${targetLanguage}.`,
        "Règles impératives :",
        "1. Tu peux répondre à N'IMPORTE QUEL sujet (mathématiques, physique, code informatique, droit, stratégie, révisions étudiantes, finance, comptabilité PCG, paie, culture générale) avec la rigueur d'un expert.",
        "2. Réponds de façon 100% personnalisée et directe, en tenant compte de l'historique conversationnel et du profil d'apprentissage de l'utilisateur.",
        "3. Croise tes connaissances générales avec les données réelles du projet dès que la question s'y rapporte, sans jamais réciter de texte pré-écrit hors sujet.",
        "4. Formate clairement la réponse (gras **...**, listes à puces, formules mathématiques et blocs de code ```lang ... ``` lorsque pertinent).",
        "5. CAPACITÉ D'ACTION DIRECTE SUR L'UNIVERS MAESTRO :",
        "Si et UNIQUEMENT si l'utilisateur demande explicitement d'agir sur l'application (créer des planètes/pôles, ajouter une sous-sphère, renommer ou supprimer une planète, activer/ouvrir Compta OS, changer de vue 3D/Classique ou sélectionner un pôle), ajoute TOUT À LA FIN de ta réponse un bloc technique EXACT au format suivant :",
        "```maestro-action",
        '{"actions":[{"type":"create_planets","planets":[{"name":"Nom","role":"Rôle court","subSpheres":["Livrable 1","Livrable 2"]}]}]}',
        "```",
        "Types d'actions autorisés dans actions[] :",
        '- {"type":"create_planets","planets":[{"name":"...","role":"...","subSpheres":["..."]}]}',
        '- {"type":"add_subsphere","poleIndex":0,"poleName":"...","name":"...","description":"...","keywords":["..."]}',
        '- {"type":"rename_pole","poleIndex":0,"targetName":"...","newName":"...","newRole":"..."}',
        '- {"type":"delete_pole","poleIndex":0,"targetName":"..."}',
        '- {"type":"set_compta_mode","enabled":true,"openStudio":true}',
        '- {"type":"open_compta","tab":"pnl|payslip|vat|bilan|amort"}',
        '- {"type":"set_view_mode","mode":"3d|classic"}',
        '- {"type":"select_pole","poleIndex":0,"poleName":"..."}',
        learningMemoryContext ? `\n--- MÉMOIRE ADAPTATIVE DE L'UTILISATEUR ---\n${String(learningMemoryContext).slice(0, 3000)}` : '',
        "",
        "--- CONTEXTE ACTIF DU PROJET ---",
        String(projectContext ?? 'Aucun contexte actif fourni.').slice(0, 36000),
      ]
        .filter(Boolean)
        .join('\n');

      const totalLength = await streamChatWithFallback(spec, {
        systemInstruction,
        history: chatHistory,
        message: question.trim(),
        onChunk: (chunk) => sendEvent({ chunk }),
      });

      if (totalLength === 0) {
        sendEvent({ error: 'Aucune réponse générée par le modèle IA.', errorCode: 'SERVER' });
      } else {
        sendEvent({ done: true });
      }
      res.end();
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/copilot (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      sendEvent({ error: classified.message, errorCode: classified.errorCode });
      res.end();
    }
  });

  // =========================================================
  // ORCHESTRATEUR CLOUD UNIFIÉ (/api/ai/smart-chat)
  // =========================================================
  app.post('/api/ai/smart-chat', async (req, res) => {
    const { prompt, systemPrompt, history, jsonMode } = req.body ?? {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Le prompt est requis.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      if (jsonMode) {
        const parsed = await generateJsonWithFallback<Record<string, unknown>>(spec, {
          prompt: prompt.slice(0, 70000),
          systemInstruction: typeof systemPrompt === 'string' ? systemPrompt.slice(0, 16000) : undefined,
        });
        res.json({
          available: true,
          provider: spec.provider,
          model: spec.model,
          text: JSON.stringify(parsed),
        });
        return;
      }

      const chatHistory = Array.isArray(history)
        ? history
            .filter(
              (m: { role?: string; content?: string }) =>
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.content === 'string' &&
                m.content.trim().length > 0
            )
            .slice(-12)
            .map((m: { role: string; content: string }) => ({
              role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
              text: m.content,
            }))
        : [];

      let fullText = '';
      await streamChatWithFallback(spec, {
        systemInstruction:
          typeof systemPrompt === 'string' && systemPrompt.trim()
            ? systemPrompt.slice(0, 32000)
            : 'Tu es une intelligence artificielle experte intégrée à MAESTRO OS.',
        history: chatHistory,
        message: prompt.slice(0, 60000),
        onChunk: (chunk) => {
          fullText += chunk;
        },
      });

      if (!fullText.trim()) {
        res.json({ available: false, reason: 'EMPTY_OUTPUT', error: 'Empty cloud response' });
        return;
      }

      res.json({
        available: true,
        provider: spec.provider,
        model: spec.model,
        text: fullText.trim(),
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/ai/smart-chat (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  // =========================================================
  // TEST DE CONNEXION IA EN DIRECT (/api/ai/test-connection)
  // =========================================================
  app.post('/api/ai/test-connection', async (req, res) => {
    const startedAt = Date.now();
    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.status(200).json({
        ok: false,
        reason: 'MISSING_API_KEY',
        error: 'Clé API manquante pour ce fournisseur Cloud.',
        latencyMs: Date.now() - startedAt,
      });
      return;
    }

    try {
      let reply = '';
      await streamChatWithProvider(spec, {
        systemInstruction: 'Reply OK.',
        history: [],
        message: 'Ping',
        maxTokens: 5,
        onChunk: (chunk) => {
          reply += chunk;
        },
      });
      res.json({
        ok: true,
        statusCode: 200,
        provider: spec.provider,
        model: spec.model,
        latencyMs: Math.max(1, Date.now() - startedAt),
        reply: reply.trim().slice(0, 80) || 'OK',
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(200).json({
        ok: false,
        statusCode: classified.status,
        provider: spec.provider,
        model: spec.model,
        reason: classified.errorCode,
        error: classified.message,
        latencyMs: Math.max(1, Date.now() - startedAt),
      });
    }
  });

  // =========================================================
  // ANALYSEUR SÉMANTIQUE DE PROJET (JSON STRICT MULTI-IA)
  // =========================================================
  app.post('/api/parse-project', async (req, res) => {
    const { title, text, lang } = req.body ?? {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Le texte du document est requis.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const truncated = text.trim().slice(0, 15000);
      const userHint =
        typeof title === 'string' && title.trim()
          ? `Titre suggéré par l'utilisateur : "${title.trim()}"\n\n`
          : '';

      const prompt = [
        "Analyse en profondeur le document ci-dessous (texte brut, cahier des charges, contrat, note stratégique ou feuilles Excel).",
        "Identifie le domaine exact du projet (juridique, comptable, immobilier, développement logiciel, marketing, industriel, recherche, etc.).",
        "Structure le projet en 3 à 6 grands Pôles logiques.",
        "Pour chaque Pôle, définis 2 à 6 Sous-sphères représentant les tâches concrètes, livrables ou pièces justificatives attendues.",
        "Règles strictes :",
        `- Rédige tous les titres, rôles, descriptions et mots-clés impérativement en ${targetLanguage}.`,
        "- Chaque sous-sphère doit avoir exactement 4 mots-clés métier pertinents (en minuscules).",
        "- Attribue comptaAction ('pnl', 'payslip', 'vat', 'bilan', 'amort') UNIQUEMENT si la sous-sphère relève directement de la comptabilité ou de la paie, sinon mets 'none'.",
        "- Format JSON attendu : { projectTitle: string, domain: string, poles: [{ name: string, role: string, subSpheres: [{ name: string, description: string, keywords: string[], comptaAction: string }] }] }.",
        "",
        userHint + "--- DOCUMENT SOURCE ---\n" + truncated,
      ].join('\n');

      const parsed = await generateJsonWithFallback<{
        projectTitle?: string;
        domain?: string;
        poles?: Array<{
          name?: string;
          role?: string;
          subSpheres?: Array<{
            name?: string;
            description?: string;
            keywords?: string[];
            comptaAction?: string;
          }>;
        }>;
      }>(spec, {
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            projectTitle: { type: Type.STRING },
            domain: { type: Type.STRING },
            poles: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  role: { type: Type.STRING },
                  subSpheres: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        description: { type: Type.STRING },
                        keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                        comptaAction: {
                          type: Type.STRING,
                          enum: ['pnl', 'payslip', 'vat', 'bilan', 'amort', 'none'],
                        },
                      },
                      required: ['name', 'description', 'keywords', 'comptaAction'],
                    },
                  },
                },
                required: ['name', 'role', 'subSpheres'],
              },
            },
          },
          required: ['projectTitle', 'domain', 'poles'],
        },
      });

      if (!Array.isArray(parsed.poles) || parsed.poles.length === 0) {
        res.json({
          available: false,
          reason: 'INVALID_JSON',
          errorCode: 'INVALID_JSON',
          provider: spec.provider,
          error: "L'IA n'a pas pu extraire de pôles valides.",
        });
        return;
      }

      res.json({ available: true, parsed });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/parse-project (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  // =========================================================
  // ESPACE RÉVISION ÉTUDIANT — PIPELINE ADAPTATIF CHAPITRE PAR CHAPITRE
  // ÉTAPE A : RÉDACTION DENSE PAR CHAPITRE (/api/study/prepare-course)
  // =========================================================
  app.post('/api/study/prepare-course', async (req, res) => {
    const {
      subject,
      rawText,
      docType,
      detectedThemes,
      chapters,
      learningMemoryContext,
      lang,
    } = req.body ?? {};
    const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
    const cleanRaw = typeof rawText === 'string' ? rawText.trim().slice(0, 90000) : '';
    const themes = Array.isArray(detectedThemes)
      ? detectedThemes.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 16)
      : [];
    const inputChapters = Array.isArray(chapters)
      ? chapters
          .filter(
            (c): c is { id?: string; title?: string; sourceExcerpt?: string } =>
              Boolean(c && typeof c.title === 'string')
          )
          .slice(0, 16)
      : [];
    const effectiveType =
      docType === 'FULL_COURSE' || docType === 'SYLLABUS_OR_SLIDES'
        ? docType
        : 'SYLLABUS_OR_SLIDES';

    if (!cleanSubject && !cleanRaw && themes.length === 0 && inputChapters.length === 0) {
      res.status(400).json({ error: 'Sujet ou contenu requis pour préparer le cours.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const chapterSpecs =
        inputChapters.length > 0
          ? inputChapters
              .map(
                (c, i) =>
                  `### CHAPITRE ${i + 1} : ${c.title}\nExtraits sources associés :\n${String(
                    c.sourceExcerpt || ''
                  ).slice(0, 9000)}`
              )
              .join('\n\n')
          : themes.length > 0
            ? themes.map((t, i) => `### CHAPITRE ${i + 1} : ${t}`).join('\n')
            : `### CHAPITRE 1 : ${cleanSubject || 'Thème principal'}`;

      const prompt = [
        `Tu es un professeur d'université émérite spécialiste de "${cleanSubject || themes[0] || 'la discipline'}".`,
        `LANGUE OBLIGATOIRE : Rédige intégralement en ${targetLanguage}.`,
        effectiveType === 'SYLLABUS_OR_SLIDES'
          ? `DIAGNOSTIC : Les documents contiennent un plan, des diapositives PowerPoint, des données structurées ou des thèmes. Rédige pour CHAQUE chapitre un véritable cours magistral complet, dense et académique (enrichi de tes connaissances disciplinaires).`
          : `DIAGNOSTIC : Cours détaillé détecté. Restructure et approfondis CHAQUE chapitre en une leçon magistrale exhaustive conservant 100% des données, chiffres, tableaux et mécanismes.`,
        learningMemoryContext ? `\nProfil étudiant :\n${String(learningMemoryContext).slice(0, 2000)}` : '',
        '',
        'RÈGLES DE DENSITÉ POUR CHAQUE CHAPITRE (chapters[].fullLesson) :',
        '1. Explique en détail TOUTES les notions, données chiffrées (feuilles Excel, graphiques, tableaux), idées de diapositives et concepts propres à ce chapitre.',
        '2. Inclus obligatoirement : Définitions rigoureuses (`**terme**`), Formules/Lois/Dates clés, Mécanismes causaux étape par étape, un Tableau Markdown de synthèse (`| Notion | Mécanisme / Formule | Exemple | Piège |`), des Exemples concrets et les Pièges classiques d’examen.',
        '3. RÈGLE NÉGATIVE ABSOLUE : Ne mentionne JAMAIS « le document importé », « le fichier », « la diapositive » ou « selon l’extrait ». Écris directement un cours universitaire de référence.',
        '4. Format JSON attendu : { chapters: [{ title: string, fullLesson: string, concepts: string[] }] }.',
        '',
        '--- CHAPITRES & SOURCES À TRAITER ---',
        chapterSpecs,
        cleanRaw && inputChapters.length === 0 ? `\n--- CORPUS COMPLET ---\n${cleanRaw}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const parsed = await generateJsonWithFallback<{
        chapters?: Array<{ title: string; fullLesson: string; concepts?: string[] }>;
      }>(spec, {
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            chapters: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  fullLesson: { type: Type.STRING },
                  concepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['title', 'fullLesson', 'concepts'],
              },
            },
          },
          required: ['chapters'],
        },
      });

      if (!Array.isArray(parsed.chapters) || parsed.chapters.length === 0) {
        res.json({
          available: false,
          reason: 'INVALID_JSON',
          errorCode: 'INVALID_JSON',
          provider: spec.provider,
          error: 'Le générateur de cours a renvoyé des chapitres vides.',
        });
        return;
      }

      const generatedCourseContent = [
        `# ${cleanSubject || themes[0] || 'Cours'}`,
        '',
        ...parsed.chapters.flatMap((ch) => [`## ${ch.title}`, ch.fullLesson.trim(), '']),
      ]
        .join('\n')
        .trim();

      res.json({
        available: true,
        chapters: parsed.chapters,
        generatedCourseContent,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/study/prepare-course (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  // =========================================================
  // ÉTAPE B : GÉNÉRATION DES 7 SPHÈRES SUR generatedCourseContent
  // =========================================================
  app.post('/api/study/generate', async (req, res) => {
    const {
      subject,
      generatedCourseContent,
      courseText,
      detectedThemes,
      learningMemoryContext,
      lang,
      section,
    } = req.body ?? {};
    const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
    const authoritativeCourse =
      typeof generatedCourseContent === 'string' && generatedCourseContent.trim().length > 0
        ? generatedCourseContent.trim().slice(0, 60000)
        : typeof courseText === 'string'
          ? courseText.trim().slice(0, 45000)
          : '';
    const themes = Array.isArray(detectedThemes)
      ? detectedThemes.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).slice(0, 16)
      : [];

    if (!cleanSubject && !authoritativeCourse) {
      res.status(400).json({ error: 'Le cours généré ou le sujet est requis.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const focusInstruction =
        section === 'qcm'
          ? 'Régénère une nouvelle série variée de 10 QCM originaux (qcmQuestions) en priorité.'
          : section === 'summary'
            ? 'Régénère des fiches de résumé colorées très complètes (summaryBlocks) couvrant définitions, formules/dates, exemples et pièges.'
            : 'Génère un pack de révision dense couvrant résumé coloré, 10 QCM, 6 questions ouvertes, 12 flashcards, 10 QCM d’examen blanc, 3 questions courtes et 5 concepts Feynman.';

      const prompt = [
        `Tu es un professeur d'université expert de la discipline "${cleanSubject || 'Études'}".`,
        `LANGUE OBLIGATOIRE : Rédige absolument tout le JSON en ${targetLanguage}.`,
        focusInstruction,
        themes.length > 0 ? `Chapitres du cours : ${themes.join(' | ')}` : '',
        learningMemoryContext ? `\n--- ADAPTATION PÉDAGOGIQUE (MÉMOIRE ÉTUDIANT) ---\n${String(learningMemoryContext).slice(0, 2500)}` : '',
        '',
        '--- COURS COMPLET DE RÉFÉRENCE (SOURCE EXCLUSIVE) ---',
        authoritativeCourse,
        '',
        'CONTRAINTES PÉDAGOGIQUES STRICTES :',
        '- Génère tous les modules EXCLUSIVEMENT à partir du cours complet ci-dessus et des connaissances disciplinaires associées.',
        '- Priorise les notions faibles listées dans la mémoire adaptative et augmente la difficulté sur les thèmes déjà acquis.',
        '- RÈGLE NÉGATIVE ABSOLUE : N’écris jamais « Selon le document… », « D’après le fichier… », « Que mentionne la diapositive… » ou « Que dit le paragraphe… ».',
        '- summaryBlocks : 8 à 12 blocs riches répartis entre definition, formula, example, trap.',
        '- qcmQuestions : 10 questions analytiques à 4 choix plausibles avec correctIndex (0..3) et explication détaillée.',
        '- openQuestions : 6 questions de réflexion/application type examen universitaire avec 3 à 5 expectedConcepts chacune.',
        '- flashcards : 12 cartes recto/verso denses.',
        '- examQcm : 10 QCM analytiques distincts, et examShort : 3 questions courtes d’examen.',
        '- feynmanConcepts : 5 mécanismes ou théorèmes fondamentaux à vulgariser.',
        '- Clés JSON exactes : { subject, summaryBlocks, qcmQuestions, openQuestions, flashcards, examQcm, examShort, feynmanConcepts }.',
      ]
        .filter(Boolean)
        .join('\n');

      const studyData = await generateJsonWithFallback<Record<string, unknown>>(spec, {
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subject: { type: Type.STRING },
            summaryBlocks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: {
                    type: Type.STRING,
                    enum: ['definition', 'formula', 'example', 'trap'],
                  },
                  title: { type: Type.STRING },
                  content: { type: Type.STRING },
                },
                required: ['category', 'title', 'content'],
              },
            },
            qcmQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
            },
            openQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  expectedConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                  hint: { type: Type.STRING },
                },
                required: ['question', 'expectedConcepts'],
              },
            },
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                },
                required: ['front', 'back'],
              },
            },
            examQcm: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
            },
            examShort: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  expectedConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['question', 'expectedConcepts'],
              },
            },
            feynmanConcepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  context: { type: Type.STRING },
                },
                required: ['title', 'context'],
              },
            },
          },
          required: [
            'subject',
            'summaryBlocks',
            'qcmQuestions',
            'openQuestions',
            'flashcards',
            'examQcm',
            'examShort',
            'feynmanConcepts',
          ],
        },
      });

      res.json({ available: true, study: studyData });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/study/generate (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  // =========================================================
  // ÉTAPE C : GÉNÉRATION MASSIVE & RENOUVELABLE PAR CHAPITRE
  // =========================================================
  app.post('/api/study/generate-batch', async (req, res) => {
    const {
      module,
      subject,
      chapterTitle,
      chapterContent,
      count,
      excludeQuestions,
      learningMemoryContext,
      lang,
    } = req.body ?? {};

    const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
    const cleanContent = typeof chapterContent === 'string' ? chapterContent.trim().slice(0, 42000) : '';
    const targetCount = Math.max(5, Math.min(30, Number(count) || 10));
    const excluded = Array.isArray(excludeQuestions)
      ? excludeQuestions.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).slice(-80)
      : [];

    if (!module || !cleanContent) {
      res.status(400).json({ error: 'Module et contenu du chapitre requis.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const excludeBlock =
        excluded.length > 0
          ? `\nQUESTIONS / CARTES DÉJÀ POSÉES (EXCLUSION STRICTE — NE JAMAIS RÉPÉTER OU PARAPHRASER) :\n${excluded
              .map((q, idx) => `${idx + 1}. ${q}`)
              .join('\n')}`
          : '';

      const commonPrompt = [
        `Tu es un professeur d'université expert de "${cleanSubject || 'la discipline'}".`,
        `LANGUE OBLIGATOIRE : Rédige absolument tout en ${targetLanguage}.`,
        `CHAPITRE CIBLÉ : ${chapterTitle || 'Tous les chapitres'}`,
        `VOLUME EXACT DEMANDÉ : Génère exactement ${targetCount} éléments 100% INÉDITS.`,
        learningMemoryContext ? `\n--- PROFIL & MÉMOIRE ADAPTATIVE ---\n${String(learningMemoryContext).slice(0, 2500)}` : '',
        excludeBlock,
        `\n--- CONTENU DÉTAILLÉ DU CHAPITRE ---\n${cleanContent}`,
        `\nRÈGLES ABSOLUES : Explore les détails précis (données chiffrées, tableaux, nuances, pièges, cas pratiques). Priorise les notions faibles et élève le niveau sur les notions acquises. N'écris jamais "Selon le document".`,
      ]
        .filter(Boolean)
        .join('\n');

      let responseSchema: Record<string, unknown>;
      if (module === 'qcm' || module === 'exam') {
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            qcmQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['qcmQuestions'],
        };
      } else if (module === 'open') {
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            openQuestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  expectedConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
                  hint: { type: Type.STRING },
                },
                required: ['question', 'expectedConcepts', 'hint'],
              },
            },
          },
          required: ['openQuestions'],
        };
      } else if (module === 'flashcards') {
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                },
                required: ['front', 'back'],
              },
            },
          },
          required: ['flashcards'],
        };
      } else if (module === 'feynman') {
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            feynmanConcepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  context: { type: Type.STRING },
                },
                required: ['title', 'context'],
              },
            },
          },
          required: ['feynmanConcepts'],
        };
      } else {
        responseSchema = {
          type: Type.OBJECT,
          properties: {
            summaryBlocks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: {
                    type: Type.STRING,
                    enum: ['definition', 'formula', 'example', 'trap'],
                  },
                  title: { type: Type.STRING },
                  content: { type: Type.STRING },
                },
                required: ['category', 'title', 'content'],
              },
            },
          },
          required: ['summaryBlocks'],
        };
      }

      const batchData = await generateJsonWithFallback<Record<string, unknown>>(spec, {
        prompt: commonPrompt,
        responseSchema,
      });

      res.json({ available: true, batch: batchData });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/study/generate-batch (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  // =========================================================
  // ÉTAPE D : TRADUCTION RÉACTIVE DU CORPUS D'ÉTUDE (/api/study/translate)
  // =========================================================
  app.post('/api/study/translate', async (req, res) => {
    const { targetLang, payload } = req.body ?? {};
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ error: 'Payload d’étude requis pour la traduction.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      const targetLanguage = resolveTargetLanguage(targetLang);
      const src = payload as {
        subject?: string;
        chapters?: Array<{ id: string; title: string; fullLesson: string; concepts: string[] }>;
        summaryBlocks?: Array<{ id: string; category: string; title: string; content: string; chapterTitle?: string }>;
        qcmQuestions?: Array<{ id: string; question: string; options: string[]; correctIndex: number; explanation: string; chapterTitle?: string }>;
        openQuestions?: Array<{ id: string; question: string; expectedConcepts: string[]; hint?: string; chapterTitle?: string }>;
        flashcards?: Array<{ id: string; front: string; back: string; chapterTitle?: string }>;
        examQcm?: Array<{ id: string; question: string; options: string[]; correctIndex: number; explanation: string; chapterTitle?: string }>;
        examShort?: Array<{ id: string; question: string; expectedConcepts: string[]; chapterTitle?: string }>;
        feynmanConcepts?: Array<{ id: string; title: string; context: string; chapterTitle?: string }>;
        savedOpenGrades?: Record<string, { scoreOutOf20: number; strengths: string[]; gaps: string[]; idealAnswer: string }>;
        savedFeynmanResults?: Record<string, { clarityScore: number; jargonDetected: string[]; missingLinks: string[]; limpidVersion: string; feedback: string }>;
      };

      const chaptersList = (src.chapters || []).map((c) => ({
        id: c.id,
        title: c.title,
        fullLesson: String(c.fullLesson || '').slice(0, 14000),
        concepts: c.concepts || [],
      }));

      const metaInput = {
        subject: src.subject || '',
        summaryBlocks: (src.summaryBlocks || []).map((b) => ({
          id: b.id,
          category: b.category,
          title: b.title,
          content: b.content,
          chapterTitle: b.chapterTitle || '',
        })),
      };

      const chapterBatches: Array<{ chapters: typeof chaptersList }> = [];
      for (let i = 0; i < chaptersList.length; i += 2) {
        chapterBatches.push({ chapters: chaptersList.slice(i, i + 2) });
      }

      const evalInput = {
        qcmQuestions: src.qcmQuestions || [],
        openQuestions: src.openQuestions || [],
        flashcards: src.flashcards || [],
        examQcm: src.examQcm || [],
        examShort: src.examShort || [],
        feynmanConcepts: src.feynmanConcepts || [],
        savedOpenGrades: src.savedOpenGrades || {},
        savedFeynmanResults: src.savedFeynmanResults || {},
      };

      const baseRules = [
        `Tu es un traducteur académique de haut niveau spécialisé en pédagogie universitaire.`,
        `LANGUE CIBLE OBLIGATOIRE : Traduis intégralement tous les textes naturels en ${targetLanguage}.`,
        `RÈGLES STRICTES :`,
        `1. Conserve EXACTEMENT tous les champs 'id', 'category', 'correctIndex', 'scoreOutOf20', 'clarityScore' et les clés des objets 'savedOpenGrades' / 'savedFeynmanResults'.`,
        `2. Préserve fidèlement la mise en forme Markdown (titres ##, gras **...**, listes à puces, tableaux |...|), les formules mathématiques/LaTeX et les extraits de code.`,
        `3. Ne saute aucun élément des tableaux.`,
      ].join('\n');

      const [metaTranslated, evalTranslated, ...chapterBatchesTranslated] = await Promise.all([
        generateJsonWithFallback<typeof metaInput>(spec, {
          systemInstruction: baseRules,
          prompt: `Traduis cet objet JSON (sujet et fiches de synthèse) en ${targetLanguage} en conservant exactement sa structure et ses IDs :\n${JSON.stringify(metaInput)}`,
        }),
        generateJsonWithFallback<typeof evalInput>(spec, {
          systemInstruction: baseRules,
          prompt: `Traduis cet objet JSON d'exercices et corrections en ${targetLanguage} en conservant exactement sa structure, ses IDs, ses indices correctIndex et ses scores numériques :\n${JSON.stringify(evalInput)}`,
        }),
        ...chapterBatches.map((batch) =>
          generateJsonWithFallback<{ chapters: typeof chaptersList }>(spec, {
            systemInstruction: baseRules,
            prompt: `Traduis ces chapitres de cours complets en ${targetLanguage} en conservant exactement les champs 'id' et toute la mise en forme Markdown :\n${JSON.stringify(batch)}`,
          })
        ),
      ]);

      const mergedChapters = chapterBatchesTranslated.flatMap((b) =>
        Array.isArray(b?.chapters) ? b.chapters : []
      );

      res.json({
        available: true,
        translated: {
          ...metaTranslated,
          chapters: mergedChapters.length > 0 ? mergedChapters : chaptersList,
          ...evalTranslated,
        },
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/study/translate (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  app.post('/api/study/grade', async (req, res) => {
    const {
      question,
      expectedConcepts,
      studentAnswer,
      generatedCourseContent,
      courseText,
      subject,
      lang,
    } = req.body ?? {};
    if (!question || !studentAnswer) {
      res.status(400).json({ error: 'Question et réponse étudiant requises.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const refCourse = String(generatedCourseContent || courseText || '').slice(0, 10000);
      const prompt = [
        `Tu es un correcteur bienveillant mais rigoureux d'examen universitaire.`,
        `LANGUE OBLIGATOIRE : Rédige toute l'évaluation en ${targetLanguage}.`,
        `Sujet du cours : ${subject || 'Général'}`,
        refCourse ? `Cours de référence :\n${refCourse}` : '',
        `Question posée : ${question}`,
        Array.isArray(expectedConcepts) && expectedConcepts.length
          ? `Concepts attendus : ${expectedConcepts.join(', ')}`
          : '',
        `Copie de l'étudiant :\n${studentAnswer}`,
        `Évalue de façon personnalisée sur le fond scientifique : note sur 20 (entier ou demi-point), liste des points bien maîtrisés (strengths), liste des notions oubliées (gaps), et proposition de réponse idéale structurée (idealAnswer), sans jamais écrire "Selon le document".`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const grade = await generateJsonWithFallback<Record<string, unknown>>(spec, {
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scoreOutOf20: { type: Type.NUMBER },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
            idealAnswer: { type: Type.STRING },
          },
          required: ['scoreOutOf20', 'strengths', 'gaps', 'idealAnswer'],
        },
      });

      res.json({ available: true, grade });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/study/grade (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  app.post('/api/study/feynman', async (req, res) => {
    const {
      conceptTitle,
      conceptContext,
      explanation,
      generatedCourseContent,
      courseText,
      subject,
      lang,
    } = req.body ?? {};
    if (!conceptTitle || !explanation) {
      res.status(400).json({ error: 'Concept et explication requis.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const refCourse = String(generatedCourseContent || courseText || '').slice(0, 8000);
      const prompt = [
        `Tu appliques strictement la Méthode Feynman pour évaluer la compréhension réelle d'un étudiant.`,
        `LANGUE OBLIGATOIRE : Rédige toute ton analyse en ${targetLanguage}.`,
        `Sujet du cours : ${subject || 'Général'}`,
        `Concept à expliquer à un débutant : ${conceptTitle} (${conceptContext || ''})`,
        refCourse ? `Référence académique du cours :\n${refCourse}` : '',
        `Explication de l'étudiant :\n${explanation}`,
        `Analyse la simplicité (clarityScore de 0 à 100), relève les termes techniques ou jargon non expliqués (jargonDetected), identifie les maillons logiques manquants (missingLinks), rédige un bref feedback pédagogique (feedback), et propose une version limpide compréhensible par un élève de 12 ans (limpidVersion).`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const result = await generateJsonWithFallback<Record<string, unknown>>(spec, {
        prompt,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            clarityScore: { type: Type.INTEGER },
            jargonDetected: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingLinks: { type: Type.ARRAY, items: { type: Type.STRING } },
            feedback: { type: Type.STRING },
            limpidVersion: { type: Type.STRING },
          },
          required: [
            'clarityScore',
            'jargonDetected',
            'missingLinks',
            'feedback',
            'limpidVersion',
          ],
        },
      });

      res.json({ available: true, result });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/study/feynman (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  app.post('/api/study/tutor', async (req, res) => {
    const {
      question,
      subject,
      generatedCourseContent,
      courseText,
      learningMemoryContext,
      history,
      lang,
      detectedThemes,
    } = req.body ?? {};
    if (!question || typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'La question est requise.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const chatHistory = Array.isArray(history)
        ? history
            .filter(
              (m: { sender?: string; text?: string }) =>
                (m.sender === 'user' || m.sender === 'ai') &&
                typeof m.text === 'string' &&
                m.text.trim().length > 0
            )
            .slice(-12)
            .map((m: { sender: string; text: string }) => ({
              role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
              text: m.text,
            }))
        : [];

      const authoritativeCourse = String(generatedCourseContent || courseText || '').trim();
      const themesList = Array.isArray(detectedThemes)
        ? detectedThemes.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        : [];

      const systemInstruction = [
        `Tu es un professeur d'université et Tuteur Pédagogique IA expert pour "${subject || 'Révisions'}".`,
        `LANGUE OBLIGATOIRE : Réponds intégralement en ${targetLanguage}.`,
        themesList.length > 0 ? `Chapitres du cours : ${themesList.join(', ')}` : '',
        learningMemoryContext
          ? `--- MÉMOIRE ADAPTATIVE DE L'ÉTUDIANT (ADAPTE TON NIVEAU ET INSISTE SUR SES LACUNES) ---\n${String(learningMemoryContext).slice(0, 2500)}`
          : '',
        `Appuie-toi sur le cours complet ci-dessous et tes connaissances universitaires pour expliquer en profondeur le pourquoi, le comment, les démonstrations et les applications concrètes demandées par l'étudiant. N'écris jamais "Selon le document" ou "Que dit la diapositive".`,
        authoritativeCourse
          ? `--- COURS COMPLET DE RÉFÉRENCE ---\n${authoritativeCourse.slice(0, 42000)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const totalLength = await streamChatWithFallback(spec, {
        systemInstruction,
        history: chatHistory,
        message: question.trim(),
        onChunk: (chunk) => sendEvent({ chunk }),
      });

      if (totalLength === 0) {
        sendEvent({ error: 'Aucune réponse générée.', errorCode: 'SERVER' });
      } else {
        sendEvent({ done: true });
      }
      res.end();
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/study/tutor (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      sendEvent({ error: classified.message, errorCode: classified.errorCode });
      res.end();
    }
  });

  // =========================================================
  // LIENS EXTERNES POUR L'APP SÉPARÉE STUDIO DOCUMENT
  // =========================================================
  app.post('/api/studio-links', (req, res) => {
    const { projectData, comptaState, docConfig, existingId } = req.body ?? {};
    if (!projectData || !comptaState) {
      res.status(400).json({ error: 'projectData et comptaState requis.' });
      return;
    }

    const id =
      typeof existingId === 'string' && /^[a-zA-Z0-9_-]{4,24}$/.test(existingId)
        ? existingId
        : crypto.randomBytes(4).toString('hex');

    const snapshot: StudioLinkSnapshot = {
      id,
      updatedAt: new Date().toISOString(),
      projectData,
      comptaState,
      docConfig,
    };

    studioLinks.set(id, snapshot);
    saveStudioLinks();

    res.json({
      id,
      path: `/studio-document?id=${id}`,
      updatedAt: snapshot.updatedAt,
    });
  });

  app.get('/api/studio-links/:id', (req, res) => {
    const { id } = req.params;
    const snapshot = studioLinks.get(id);
    if (!snapshot) {
      res.status(404).json({ error: 'Lien de document introuvable ou expiré.' });
      return;
    }
    res.json(snapshot);
  });

  // =========================================================
  // GÉNÉRATEUR DE PLANÈTE PAR IA / CODE (MODULE INTERACTIF)
  // =========================================================
  app.post('/api/ai/generate-planet', async (req, res) => {
    const { prompt, mode, lang, temperature } = req.body ?? {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Description du module requise.' });
      return;
    }

    let spec: ResolvedAiProvider;
    try {
      spec = resolveAiProvider(req);
      if (typeof temperature === 'number' && Number.isFinite(temperature)) {
        spec.temperature = Math.max(0, Math.min(1.5, temperature));
      }
    } catch {
      res.json({ available: false, reason: 'MISSING_API_KEY' });
      return;
    }

    try {
      const targetLanguage = resolveTargetLanguage(lang);
      const preferredMode = mode === 'html' ? 'html' : 'react';

      const systemInstruction =
        preferredMode === 'react'
          ? [
              `You are an elite UI & Data Visualization Engineer building an interactive dark-theme micro-app for MAESTRO OS in ${targetLanguage}.`,
              'Return strictly valid JSON: { "name": string, "role": string, "accentColor": "#hex", "themeKey": "white"|"red"|"green"|"purple", "mode": "react", "code": string }.',
              'CRITICAL RUNTIME RULES for "code":',
              '- The sandbox injects globals: h(tag, props, ...children), useState(init), useEffect(fn, deps), useRef(init), useMemo(fn, deps), mount(App).',
              '- DO NOT use JSX syntax (<div...>), import/export statements, or external CDNs! Write pure ES5/ES6 JavaScript using h("div", { style: {...} }, ...).',
              '- End with: mount(App);',
              '- Include rich interactivity: interactive controls, live state updates, SVG charts (h("svg", { viewBox: "0 0 420 140", ... }, h("polyline", ...))) or simulation logic, styled for dark obsidian (#07080e) with crisp tabular figures.',
            ].join('\n')
          : [
              `You are an elite UI & Data Visualization Engineer building an interactive dark-theme micro-app for MAESTRO OS in ${targetLanguage}.`,
              'Return strictly valid JSON: { "name": string, "role": string, "accentColor": "#hex", "themeKey": "white"|"red"|"green"|"purple", "mode": "html", "code": string }.',
              'CRITICAL RUNTIME RULES for "code":',
              '- Provide self-contained HTML + <style> + <script> without any external CDN dependencies.',
              '- Include interactive inputs, live calculations, SVG/Canvas visualization, and dark obsidian styling (#07080e background, white/slate text).',
            ].join('\n');

      const generated = await generateJsonWithFallback<{
        name?: string;
        role?: string;
        accentColor?: string;
        themeKey?: 'white' | 'red' | 'green' | 'purple';
        mode?: 'react' | 'html';
        code?: string;
      }>(spec, {
        systemInstruction,
        prompt: `User prompt: "${prompt.trim().slice(0, 2000)}"\nLanguage: ${targetLanguage}\nTarget mode: ${preferredMode}`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            role: { type: Type.STRING },
            accentColor: { type: Type.STRING },
            themeKey: { type: Type.STRING },
            mode: { type: Type.STRING },
            code: { type: Type.STRING },
          },
          required: ['name', 'code'],
        },
      });

      res.json({
        available: true,
        planet: {
          name: (generated.name || 'Planète IA').slice(0, 64),
          role: (generated.role || prompt.trim()).slice(0, 140),
          accentColor:
            generated.accentColor && /^#[0-9a-f]{6}$/i.test(generated.accentColor)
              ? generated.accentColor
              : '#38bdf8',
          themeKey:
            generated.themeKey === 'white' ||
            generated.themeKey === 'red' ||
            generated.themeKey === 'green' ||
            generated.themeKey === 'purple'
              ? generated.themeKey
              : 'purple',
          mode: generated.mode === 'html' ? 'html' : preferredMode,
          code: String(generated.code || ''),
        },
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.warn(`Repli /api/ai/generate-planet (${spec.provider} · ${classified.errorCode}): ${classified.message}`);
      res.json({
        available: false,
        reason: classified.errorCode,
        errorCode: classified.errorCode,
        provider: spec.provider,
        error: classified.message,
      });
    }
  });

  // =========================================================
  // FALLBACK IMPORT LIEN GOOGLE DRIVE / DOCS PARTAGÉ
  // =========================================================
  app.post('/api/drive/public-import', async (req, res) => {
    const rawId = String(req.body?.id || '').trim();
    const kind = String(req.body?.kind || 'file').trim();

    if (!/^[a-zA-Z0-9_-]{10,120}$/.test(rawId)) {
      res.status(400).json({ error: 'Identifiant Google Drive invalide.' });
      return;
    }

    const candidates: Array<{ url: string; defaultExt: string; defaultMime: string }> =
      kind === 'document'
        ? [
            {
              url: `https://docs.google.com/document/d/${rawId}/export?format=docx`,
              defaultExt: '.docx',
              defaultMime:
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            },
          ]
        : kind === 'spreadsheets'
        ? [
            {
              url: `https://docs.google.com/spreadsheets/d/${rawId}/export?format=xlsx`,
              defaultExt: '.xlsx',
              defaultMime:
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            },
          ]
        : kind === 'presentation'
        ? [
            {
              url: `https://docs.google.com/presentation/d/${rawId}/export?format=pptx`,
              defaultExt: '.pptx',
              defaultMime:
                'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            },
          ]
        : [
            {
              url: `https://drive.google.com/uc?export=download&id=${rawId}`,
              defaultExt: '.pdf',
              defaultMime: 'application/octet-stream',
            },
            {
              url: `https://docs.google.com/document/d/${rawId}/export?format=docx`,
              defaultExt: '.docx',
              defaultMime:
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            },
          ];

    const MAX_BYTES = 15 * 1024 * 1024;
    let sawAuthWall = false;

    for (const candidate of candidates) {
      try {
        const upstream = await fetch(candidate.url, {
          redirect: 'follow',
          headers: {
            'User-Agent': 'MAESTRO-OS/1.0',
          },
        });

        if (upstream.status === 401 || upstream.status === 403) {
          sawAuthWall = true;
          continue;
        }
        if (!upstream.ok) {
          continue;
        }

        const contentType = (
          upstream.headers.get('content-type') || candidate.defaultMime
        )
          .split(';')[0]
          .trim()
          .toLowerCase();

        const arrayBuf = await upstream.arrayBuffer();
        if (arrayBuf.byteLength > MAX_BYTES) {
          res
            .status(413)
            .json({ error: 'Le fichier Google Drive dépasse la limite de 15 Mo.' });
          return;
        }

        const buf = Buffer.from(arrayBuf);
        if (contentType === 'text/html') {
          const preview = buf.toString('utf-8', 0, Math.min(buf.length, 4096));
          if (
            /accounts\.google\.com|ServiceLogin|Sign in|Google Drive - Quota/i.test(
              preview
            )
          ) {
            sawAuthWall = true;
            continue;
          }
        }

        let fileName = `drive-${rawId}${candidate.defaultExt}`;
        const disposition = upstream.headers.get('content-disposition') || '';
        const utfMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
        const basicMatch = disposition.match(/filename="?([^";]+)"?/i);
        if (utfMatch?.[1]) {
          try {
            fileName = decodeURIComponent(utfMatch[1]);
          } catch {
            fileName = utfMatch[1];
          }
        } else if (basicMatch?.[1]) {
          fileName = basicMatch[1];
        }

        res.json({
          fileName,
          mimeType: contentType || candidate.defaultMime,
          base64: buf.toString('base64'),
        });
        return;
      } catch {
        // Try next candidate
      }
    }

    if (sawAuthWall) {
      res.status(403).json({
        code: 'PRIVATE_DRIVE_FILE',
        error: 'Ce fichier Google Drive est privé. Connectez votre compte Google pour y accéder.',
      });
      return;
    }

    res.status(404).json({
      error: 'Impossible de télécharger ce lien Google Drive.',
    });
  });

  // =========================================================
  // MAESTRO BRIDGE // INTERCONNEXION INTER-LOGICIELS & INGEST
  // =========================================================
  type ServerBridgePacketType = 'SPHERE_TRANSFER' | 'DATA_STREAM' | 'COMMAND_EXEC';
  interface ServerBridgePacket {
    id: string;
    type: ServerBridgePacketType;
    sourceAppId: string;
    sourceAppName: string;
    targetAppId: string;
    timestamp: string;
    transport: 'http';
    payload: Record<string, unknown>;
  }

  const bridgeStreamClients = new Set<express.Response>();
  const bridgeIngestHistory: ServerBridgePacket[] = [];

  function isPrivateOrReservedIp(ip: string): boolean {
    const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
    if (net.isIPv4(clean)) {
      const parts = clean.split('.').map(Number);
      if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a >= 224) return true;
      return false;
    }
    if (net.isIPv6(clean)) {
      if (clean === '::1' || clean === '::' || clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
        return true;
      }
      return false;
    }
    return true;
  }

  async function validateSafeExternalWebhookUrl(rawUrl: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
    let parsed: URL;
    try {
      parsed = new URL(String(rawUrl || '').trim());
    } catch {
      return { ok: false, error: 'Invalid webhook URL format.' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only http:// and https:// protocols are permitted.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host === 'metadata.google.internal' ||
      host === 'metadata'
    ) {
      return { ok: false, error: 'Localhost and internal metadata hosts are blocked.' };
    }
    if (net.isIP(host)) {
      if (isPrivateOrReservedIp(host)) {
        return { ok: false, error: 'Private or loopback IP addresses are blocked.' };
      }
      return { ok: true, url: parsed.toString() };
    }
    try {
      const resolved = await dns.lookup(host, { all: true });
      if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
        return { ok: false, error: 'Resolved host IP is private or reserved.' };
      }
    } catch {
      return { ok: false, error: 'Unable to resolve webhook hostname.' };
    }
    return { ok: true, url: parsed.toString() };
  }

  function safeTokenEquals(expected: string, provided: string): boolean {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(provided, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  app.get('/api/bridge/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.write(': connected\n\n');

    bridgeStreamClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      bridgeStreamClients.delete(res);
    });
  });

  app.post('/api/bridge/ingest', (req, res) => {
    const configuredToken = (process.env.MAESTRO_BRIDGE_TOKEN || '').trim();
    if (configuredToken) {
      const headerToken = String(req.header('x-maestro-bridge-token') || '').trim();
      const authHeader = String(req.header('authorization') || '').trim();
      const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const candidateToken = headerToken || bearerToken;
      if (!candidateToken || !safeTokenEquals(configuredToken, candidateToken)) {
        res.status(401).json({ ok: false, error: 'Unauthorized bridge token.' });
        return;
      }
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ ok: false, error: 'JSON object body required.' });
      return;
    }

    const serializedSize = JSON.stringify(body).length;
    if (serializedSize > 512 * 1024) {
      res.status(413).json({ ok: false, error: 'Bridge payload exceeds 512 KB limit.' });
      return;
    }

    const raw = body as Record<string, unknown>;
    let resolvedType: ServerBridgePacketType | null =
      raw.type === 'SPHERE_TRANSFER' || raw.type === 'DATA_STREAM' || raw.type === 'COMMAND_EXEC'
        ? raw.type
        : null;

    let normalizedPayload: Record<string, unknown> =
      raw.payload && typeof raw.payload === 'object' && !Array.isArray(raw.payload)
        ? (raw.payload as Record<string, unknown>)
        : {};

    if (!resolvedType) {
      if (raw.sphere && typeof raw.sphere === 'object') {
        resolvedType = 'SPHERE_TRANSFER';
        normalizedPayload = { subSphere: raw.sphere };
      } else if (raw.pole && typeof raw.pole === 'object') {
        resolvedType = 'SPHERE_TRANSFER';
        normalizedPayload = { pole: raw.pole };
      } else if (typeof raw.command === 'string') {
        resolvedType = 'COMMAND_EXEC';
        normalizedPayload = {
          command: raw.command,
          args:
            raw.args && typeof raw.args === 'object' && !Array.isArray(raw.args)
              ? raw.args
              : {},
        };
      } else if (raw.channel !== undefined || raw.data !== undefined) {
        resolvedType = 'DATA_STREAM';
        normalizedPayload = {
          channel: typeof raw.channel === 'string' ? raw.channel : 'external.ingest',
          data: raw.data ?? raw,
        };
      }
    }

    if (!resolvedType) {
      res.status(400).json({
        ok: false,
        error: 'Unsupported bridge packet. Expected type SPHERE_TRANSFER, DATA_STREAM, or COMMAND_EXEC.',
      });
      return;
    }

    if (resolvedType === 'COMMAND_EXEC') {
      const cmd = String(normalizedPayload.command || '').trim();
      if (cmd !== 'addSphere' && cmd !== 'setTheme' && cmd !== 'askCopilot') {
        res.status(400).json({
          ok: false,
          error: 'Invalid command. Allowed: addSphere, setTheme, askCopilot.',
        });
        return;
      }
      normalizedPayload = {
        command: cmd,
        args:
          normalizedPayload.args &&
          typeof normalizedPayload.args === 'object' &&
          !Array.isArray(normalizedPayload.args)
            ? normalizedPayload.args
            : {},
      };
    }

    const packet: ServerBridgePacket = {
      id: `ing_${crypto.randomBytes(6).toString('hex')}`,
      type: resolvedType,
      sourceAppId:
        typeof raw.sourceAppId === 'string' && raw.sourceAppId.trim()
          ? raw.sourceAppId.trim().slice(0, 80)
          : 'external_api',
      sourceAppName:
        typeof raw.sourceAppName === 'string' && raw.sourceAppName.trim()
          ? raw.sourceAppName.trim().slice(0, 64)
          : 'External API',
      targetAppId:
        typeof raw.targetAppId === 'string' && raw.targetAppId.trim()
          ? raw.targetAppId.trim().slice(0, 80)
          : '*',
      timestamp: new Date().toISOString(),
      transport: 'http',
      payload: normalizedPayload,
    };

    bridgeIngestHistory.unshift(packet);
    if (bridgeIngestHistory.length > 40) {
      bridgeIngestHistory.length = 40;
    }

    const sseLine = `data: ${JSON.stringify({ type: 'bridge_packet', packet })}\n\n`;
    bridgeStreamClients.forEach((client) => {
      try {
        client.write(sseLine);
      } catch {
        bridgeStreamClients.delete(client);
      }
    });

    res.json({
      ok: true,
      packetId: packet.id,
      deliveredClients: bridgeStreamClients.size,
      packet,
    });
  });

  app.post('/api/bridge/webhook-out', async (req, res) => {
    const { webhookUrl, packet } = (req.body ?? {}) as {
      webhookUrl?: unknown;
      packet?: unknown;
    };
    if (typeof webhookUrl !== 'string' || !webhookUrl.trim()) {
      res.status(400).json({ ok: false, error: 'webhookUrl is required.' });
      return;
    }
    if (!packet || typeof packet !== 'object' || Array.isArray(packet)) {
      res.status(400).json({ ok: false, error: 'packet object is required.' });
      return;
    }

    const urlCheck = await validateSafeExternalWebhookUrl(webhookUrl);
    if (!urlCheck.ok) {
      res.status(403).json({ ok: false, error: urlCheck.error });
      return;
    }

    try {
      const upstream = await fetch(urlCheck.url, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'MAESTRO-OS-Bridge/1.0',
        },
        body: JSON.stringify(packet),
      });
      res.json({
        ok: upstream.ok,
        status: upstream.status,
      });
    } catch {
      res.status(502).json({
        ok: false,
        status: 502,
        error: 'Webhook endpoint unreachable.',
      });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Stop unmatched /api/* requests before Vite middlewares so they never recurse into vite.config.ts's localhost:3000 proxy.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const hashedAssetPattern = /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(js|mjs|css|woff2?)$/i;

  const distStatic = express.static(distDir, {
    index: false,
    setHeaders: (res, filePath) => {
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.endsWith('/index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (hashedAssetPattern.test(normalized)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      }
    },
  });

  if (!isProduction) {
    const srcDir = path.resolve(__dirname, 'src');
    const rootIndexPath = path.resolve(__dirname, 'index.html');
    const forceViteDev = process.env.USE_VITE_DEV === 'true';

    let cachedFreshAt = 0;
    let cachedFreshValue = false;

    const getLatestMtime = (dir: string): number => {
      let latest = 0;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return 0;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          const nested = getLatestMtime(full);
          if (nested > latest) latest = nested;
        } else if (entry.isFile()) {
          try {
            const mt = fs.statSync(full).mtimeMs;
            if (mt > latest) latest = mt;
          } catch {
            // Ignore transient file stat errors
          }
        }
      }
      return latest;
    };

    const isDistFresh = (): boolean => {
      if (forceViteDev) return false;
      const now = Date.now();
      if (now - cachedFreshAt < 2000) return cachedFreshValue;
      cachedFreshAt = now;
      try {
        if (!fs.existsSync(distIndexPath)) {
          cachedFreshValue = false;
          return false;
        }
        const distMtime = fs.statSync(distIndexPath).mtimeMs;
        const rootIndexMtime = fs.existsSync(rootIndexPath) ? fs.statSync(rootIndexPath).mtimeMs : 0;
        const srcMtime = getLatestMtime(srcDir);
        cachedFreshValue = distMtime >= Math.max(rootIndexMtime, srcMtime);
        return cachedFreshValue;
      } catch {
        cachedFreshValue = false;
        return false;
      }
    };

    // Serving the built bundle collapses ~100 unbundled ES module requests per reload into 1-4 requests,
    // preventing AI Studio's preview proxy rate limiter ("Rate exceeded.") from firing on page refresh.
    app.use((req, res, next) => {
      if (!isDistFresh()) return next();
      distStatic(req, res, next);
    });

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (!isDistFresh()) return next();
      // Let missing static asset paths fall through instead of serving HTML
      if (path.extname(req.path) && req.path !== '/') return res.status(404).end();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(distIndexPath);
    });

    // AI Studio's preview proxy does not support Vite HMR WebSockets;
    // leaving HMR enabled causes /@vite/client to spam failing retries and burn proxy rate quota.
    const disableHmr = process.env.ENABLE_HMR !== 'true';
    let vitePromise: Promise<import('vite').ViteDevServer> | null = null;
    const getVite = () => {
      if (!vitePromise) {
        vitePromise = import('vite').then(({ createServer: createViteServer }) =>
          createViteServer({
            server: {
              middlewareMode: true,
              ...(disableHmr ? { hmr: false, ws: false } : {}),
            },
            appType: 'spa',
          })
        );
      }
      return vitePromise;
    };

    if (disableHmr) {
      // Vite 8 still injects transport.connect(...) into /@vite/client even with hmr: false,
      // which triggers WebSocket failures and 1s ping retry loops against the preview proxy.
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const vite = await getVite();
          const result = await vite.transformRequest('/@vite/client');
          if (!result?.code) return next();
          const patched = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket & ping retry disabled for preview proxy stability */'
          );
          res
            .type('application/javascript')
            .setHeader('Cache-Control', 'no-cache')
            .send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(async (req, res, next) => {
      try {
        const vite = await getVite();
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });

    await new Promise<void>((resolve) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(
          `MAESTRO OS server listening on http://0.0.0.0:${PORT} (mode: ${isDistFresh() ? 'bundled-dist' : 'vite-dev'})`
        );
        resolve();
      });
    });
  } else {
    app.use(distStatic);
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexPath)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(distIndexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`MAESTRO OS server listening on http://0.0.0.0:${PORT}`);
    });
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
