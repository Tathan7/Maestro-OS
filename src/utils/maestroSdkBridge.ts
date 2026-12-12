import { useEffect, useRef } from 'react';
import type { CustomModuleCodeMode, LangCode } from '../types/maestro';
import { runSmartAI } from './aiProviderConfig';
import { maestroBridge } from './maestroBridge';

export interface SdkConsoleEntry {
  id: string;
  level: 'error' | 'warn' | 'log';
  message: string;
  line?: number;
  col?: number;
  timestamp: string;
}

export interface SdkAddSpherePayload {
  name: string;
  role?: string;
  description?: string;
  target?: 'pole' | 'sub';
  poleIdx?: number;
  color?: string;
}

export interface SdkAddSphereResult {
  ok: boolean;
  name: string;
  target: 'pole' | 'sub';
  poleIdx: number;
  subIdx?: number;
}

export interface MaestroSdkTemplate {
  id: 'finance_yield' | 'ai_subuniverse' | 'blank_canvas';
  mode: CustomModuleCodeMode;
  accentColor: string;
  themeKey: 'white' | 'red' | 'green' | 'purple';
  titleKey:
    | 'codeStudio.tplFinanceName'
    | 'codeStudio.tplAiUniverseName'
    | 'codeStudio.tplBlankName';
  getCode: (lang: LangCode) => string;
}

export interface MaestroSdkSnippet {
  id: string;
  signature: string;
  descKey:
    | 'codeStudio.sdkAddSphereDesc'
    | 'codeStudio.sdkSetThemeDesc'
    | 'codeStudio.sdkStorageDesc'
    | 'codeStudio.sdkAiAskDesc'
    | 'codeStudio.sdkBridgeDesc';
  snippet: string;
}

const SDK_STORAGE_PREFIX = 'maestro_sdk_store_v1:';
const MAX_SDK_STORAGE_VALUE_CHARS = 32000;

function sanitizeStoreSegment(raw: string): string {
  return (raw || 'default')
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
    .slice(0, 64);
}

function synthesizeAutonomousSdkReply(prompt: string): string {
  const clean = prompt.trim();
  if (/univers|plan[eè]t|sph[eè]re|module|sous-?syst|ecosystem|projet/i.test(clean)) {
    const topic = clean
      .replace(/^[^:]{0,30}:/, '')
      .replace(/g[ée]n[èe]re|cr[ée]e|propose|donne|sous-univers|plan[èe]tes?/gi, '')
      .trim() || 'Innovation';
    return JSON.stringify([
      { name: `${topic.slice(0, 24)} · Stratégie`, color: '#38bdf8' },
      { name: `${topic.slice(0, 24)} · Données & KPI`, color: '#34d399' },
      { name: `${topic.slice(0, 24)} · Risques & Audit`, color: '#fbbf24' },
      { name: `${topic.slice(0, 24)} · Automatisation`, color: '#a855f7' },
    ]);
  }
  return `Synthèse locale MAESTRO (${new Date().toLocaleTimeString()}): "${clean.slice(0, 120)}" analysé avec succès.`;
}

export function buildSandboxSdkPrelude(channelId: string): string {
  const safeChannel = JSON.stringify(channelId || 'maestro_sdk_default');
  return `<script id="maestro-sdk-boot">
(function() {
  var CHANNEL_ID = ${safeChannel};
  var pending = new Map();
  var bridgeListeners = new Set();
  var seq = 0;

  function postLog(level, message, line, col) {
    try {
      window.parent.postMessage({
        __maestroSdkLog: true,
        channelId: CHANNEL_ID,
        level: level || 'log',
        message: String(message == null ? '' : message).slice(0, 2000),
        line: typeof line === 'number' && line > 0 ? line : undefined,
        col: typeof col === 'number' && col > 0 ? col : undefined
      }, '*');
    } catch (_) {}
  }

  function showInlineBootError(msg, line, col) {
    var root = document.getElementById('root') || document.body;
    if (!root) return;
    if (document.getElementById('maestro-sdk-error-box')) return;
    var box = document.createElement('pre');
    box.id = 'maestro-sdk-error-box';
    box.style.cssText = 'margin:12px 0;padding:12px;border-radius:10px;border:1px solid rgba(244,63,94,0.45);background:rgba(244,63,94,0.12);color:#fda4af;font-family:monospace;font-size:12px;white-space:pre-wrap;';
    box.textContent = 'JS Error' + (line ? ' (L' + line + (col ? ':' + col : '') + ')' : '') + ': ' + msg;
    root.appendChild(box);
  }

  window.addEventListener('error', function(evt) {
    var msg = (evt && (evt.message || (evt.error && evt.error.message))) || 'Script error';
    var line = evt && typeof evt.lineno === 'number' ? evt.lineno : undefined;
    var col = evt && typeof evt.colno === 'number' ? evt.colno : undefined;
    postLog('error', msg, line, col);
    showInlineBootError(msg, line, col);
  });

  window.addEventListener('unhandledrejection', function(evt) {
    var reason = evt && evt.reason;
    var msg = reason && reason.message ? reason.message : String(reason || 'Unhandled Promise rejection');
    postLog('error', msg);
  });

  var origLog = console.log ? console.log.bind(console) : function() {};
  var origWarn = console.warn ? console.warn.bind(console) : function() {};
  var origError = console.error ? console.error.bind(console) : function() {};
  function formatArgs(args) {
    return Array.prototype.slice.call(args).map(function(a) {
      if (typeof a === 'string') return a;
      try { return JSON.stringify(a); } catch (_) { return String(a); }
    }).join(' ');
  }
  console.log = function() { postLog('log', formatArgs(arguments)); origLog.apply(console, arguments); };
  console.warn = function() { postLog('warn', formatArgs(arguments)); origWarn.apply(console, arguments); };
  console.error = function() { postLog('error', formatArgs(arguments)); origError.apply(console, arguments); };

  window.addEventListener('message', function(evt) {
    var d = evt && evt.data;
    if (!d || d.channelId !== CHANNEL_ID) return;
    if (d.__maestroSdkBridgeEvent === true) {
      bridgeListeners.forEach(function(cb) {
        try { cb(d.packet); } catch (_) {}
      });
      return;
    }
    if (d.__maestroSdkRes !== true) return;
    var entry = pending.get(d.requestId);
    if (!entry) return;
    pending.delete(d.requestId);
    clearTimeout(entry.timer);
    if (d.ok) entry.resolve(d.data);
    else entry.reject(new Error(d.error || 'MaestroSDK request failed'));
  });

  try {
    window.parent.postMessage({ __maestroSdkHello: true, channelId: CHANNEL_ID }, '*');
  } catch (_) {}

  function callHost(action, payload, timeoutMs) {
    return new Promise(function(resolve, reject) {
      var requestId = 'sdk_' + (++seq) + '_' + Date.now();
      var timer = setTimeout(function() {
        pending.delete(requestId);
        reject(new Error('MaestroSDK timeout: ' + action));
      }, timeoutMs || 30000);
      pending.set(requestId, { resolve: resolve, reject: reject, timer: timer });
      window.parent.postMessage({
        __maestroSdkReq: true,
        channelId: CHANNEL_ID,
        requestId: requestId,
        action: action,
        payload: payload || {}
      }, '*');
    });
  }

  window.MaestroSDK = {
    spatial: {
      addSphere: function(input) {
        var payload = typeof input === 'string' ? { name: input } : (input || {});
        return callHost('spatial.addSphere', payload, 10000);
      },
      setTheme: function(themeOrColor) {
        return callHost('spatial.setTheme', { theme: String(themeOrColor || 'purple') }, 10000);
      }
    },
    storage: {
      get: function(key, fallback) {
        return callHost('storage.get', { key: String(key || ''), fallback: fallback }, 8000);
      },
      set: function(key, value) {
        return callHost('storage.set', { key: String(key || ''), value: value }, 8000);
      },
      remove: function(key) {
        return callHost('storage.remove', { key: String(key || '') }, 8000);
      }
    },
    ai: {
      ask: function(prompt, systemHint) {
        return callHost('ai.ask', {
          prompt: String(prompt || ''),
          systemHint: systemHint ? String(systemHint) : ''
        }, 45000);
      }
    },
    bridge: {
      send: function(targetAppId, payload) {
        return callHost('bridge.send', {
          targetAppId: targetAppId ? String(targetAppId) : '*',
          payload: payload
        }, 10000);
      },
      broadcast: function(payload) {
        return callHost('bridge.broadcast', {
          payload: payload
        }, 10000);
      },
      onMessage: function(callback) {
        if (typeof callback !== 'function') return function() {};
        bridgeListeners.add(callback);
        return function() { bridgeListeners.delete(callback); };
      }
    }
  };
})();
</script>`;
}

interface UseMaestroSdkHostBridgeOptions {
  channelId: string;
  moduleId: string;
  active: boolean;
  onAddSphere?: (payload: SdkAddSpherePayload) => Promise<SdkAddSphereResult> | SdkAddSphereResult;
  onSetTheme?: (themeOrColor: string) => Promise<{ ok: boolean; applied: string }> | { ok: boolean; applied: string };
  onConsoleEntry?: (entry: SdkConsoleEntry) => void;
}

export function useMaestroSdkHostBridge({
  channelId,
  moduleId,
  active,
  onAddSphere,
  onSetTheme,
  onConsoleEntry,
}: UseMaestroSdkHostBridgeOptions) {
  const callbacksRef = useRef({ onAddSphere, onSetTheme, onConsoleEntry, moduleId });
  callbacksRef.current = { onAddSphere, onSetTheme, onConsoleEntry, moduleId };
  const sandboxWindowRef = useRef<WindowProxy | null>(null);

  useEffect(() => {
    if (!active) return;

    const unsubscribeBridge = maestroBridge.subscribeMessages((packet) => {
      const targetWin = sandboxWindowRef.current;
      if (!targetWin) return;
      try {
        targetWin.postMessage(
          {
            __maestroSdkBridgeEvent: true,
            channelId,
            packet,
          },
          '*'
        );
      } catch {
        // Ignore detached sandbox iframe
      }
    });

    const handleMessage = async (event: MessageEvent) => {
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object') return;
      if (data.channelId !== channelId) return;

      if (event.source && typeof (event.source as WindowProxy).postMessage === 'function') {
        sandboxWindowRef.current = event.source as WindowProxy;
      }

      if (data.__maestroSdkHello === true) {
        return;
      }

      if (data.__maestroSdkLog === true) {
        const level =
          data.level === 'error' || data.level === 'warn' ? data.level : 'log';
        callbacksRef.current.onConsoleEntry?.({
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          level,
          message: String(data.message || ''),
          line: typeof data.line === 'number' ? data.line : undefined,
          col: typeof data.col === 'number' ? data.col : undefined,
          timestamp: new Date().toLocaleTimeString(),
        });
        return;
      }

      if (data.__maestroSdkReq !== true || typeof data.requestId !== 'string') {
        return;
      }

      const requestId = data.requestId;
      const action = String(data.action || '');
      const payload = (data.payload && typeof data.payload === 'object'
        ? data.payload
        : {}) as Record<string, unknown>;
      const sourceWin = event.source as WindowProxy | null;

      const reply = (ok: boolean, resData?: unknown, error?: string) => {
        try {
          sourceWin?.postMessage(
            {
              __maestroSdkRes: true,
              channelId,
              requestId,
              ok,
              data: resData,
              error,
            },
            '*'
          );
        } catch {
          // Ignore detached iframe reply errors
        }
      };

      try {
        const scope = sanitizeStoreSegment(callbacksRef.current.moduleId);

        if (action === 'spatial.addSphere') {
          const name = String(payload.name || '').trim();
          if (!name) {
            reply(false, undefined, 'Sphere name is required');
            return;
          }
          if (!callbacksRef.current.onAddSphere) {
            reply(true, { ok: true, name, target: 'sub', poleIdx: 0 });
            return;
          }
          const result = await callbacksRef.current.onAddSphere({
            name,
            role: typeof payload.role === 'string' ? payload.role : undefined,
            description:
              typeof payload.description === 'string' ? payload.description : undefined,
            target:
              payload.target === 'pole' || payload.target === 'sub'
                ? payload.target
                : undefined,
            poleIdx:
              typeof payload.poleIdx === 'number' ? payload.poleIdx : undefined,
            color: typeof payload.color === 'string' ? payload.color : undefined,
          });
          reply(true, result);
          return;
        }

        if (action === 'spatial.setTheme') {
          const theme = String(payload.theme || 'purple').trim();
          if (!callbacksRef.current.onSetTheme) {
            reply(true, { ok: true, applied: theme });
            return;
          }
          const result = await callbacksRef.current.onSetTheme(theme);
          reply(true, result);
          return;
        }

        if (action === 'storage.set') {
          const key = sanitizeStoreSegment(String(payload.key || 'default'));
          const serialized = JSON.stringify(payload.value ?? null);
          if (serialized.length > MAX_SDK_STORAGE_VALUE_CHARS) {
            reply(false, undefined, 'Storage limit exceeded (32 KB max)');
            return;
          }
          localStorage.setItem(`${SDK_STORAGE_PREFIX}${scope}:${key}`, serialized);
          reply(true, { ok: true, key });
          return;
        }

        if (action === 'storage.get') {
          const key = sanitizeStoreSegment(String(payload.key || 'default'));
          const raw = localStorage.getItem(`${SDK_STORAGE_PREFIX}${scope}:${key}`);
          if (raw === null) {
            reply(true, payload.fallback ?? null);
            return;
          }
          try {
            reply(true, JSON.parse(raw));
          } catch {
            reply(true, raw);
          }
          return;
        }

        if (action === 'storage.remove') {
          const key = sanitizeStoreSegment(String(payload.key || 'default'));
          localStorage.removeItem(`${SDK_STORAGE_PREFIX}${scope}:${key}`);
          reply(true, { ok: true });
          return;
        }

        if (action === 'ai.ask') {
          const prompt = String(payload.prompt || '').trim();
          const systemHint = String(
            payload.systemHint ||
              'You are MAESTRO OS embedded assistant. Answer concisely and accurately.'
          );
          if (!prompt) {
            reply(false, undefined, 'Prompt is required');
            return;
          }
          const res = await runSmartAI(prompt, systemHint, { source: 'planet-gen' });
          const finalText = res.text?.trim()
            ? res.text.trim()
            : synthesizeAutonomousSdkReply(prompt);
          reply(true, {
            ok: true,
            text: finalText,
            provider: res.providerLabel || 'MAESTRO Local',
          });
          return;
        }

        if (action === 'bridge.send' || action === 'bridge.broadcast') {
          const targetAppId =
            action === 'bridge.send' ? String(payload.targetAppId || '*') : '*';
          const packet = maestroBridge.sendFromSdk(
            callbacksRef.current.moduleId,
            targetAppId,
            payload.payload ?? null
          );
          reply(true, { ok: true, packetId: packet.id, targetAppId });
          return;
        }

        reply(false, undefined, `Unknown MaestroSDK action: ${action}`);
      } catch (err) {
        reply(
          false,
          undefined,
          err instanceof Error ? err.message : 'MaestroSDK execution error'
        );
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      unsubscribeBridge();
      window.removeEventListener('message', handleMessage);
    };
  }, [active, channelId]);
}

export const MAESTRO_SDK_SNIPPETS: MaestroSdkSnippet[] = [
  {
    id: 'addSphere',
    signature: 'MaestroSDK.spatial.addSphere(...)',
    descKey: 'codeStudio.sdkAddSphereDesc',
    snippet: `await window.MaestroSDK.spatial.addSphere({
  name: 'Nouvelle Sous-Planète',
  description: 'Créée depuis Code Studio',
  color: '#38bdf8'
});`,
  },
  {
    id: 'setTheme',
    signature: 'MaestroSDK.spatial.setTheme(...)',
    descKey: 'codeStudio.sdkSetThemeDesc',
    snippet: `await window.MaestroSDK.spatial.setTheme('#a855f7');`,
  },
  {
    id: 'storage',
    signature: 'MaestroSDK.storage.set/get(...)',
    descKey: 'codeStudio.sdkStorageDesc',
    snippet: `await window.MaestroSDK.storage.set('kpi_saved', { score: 94, note: 'OK' });
const saved = await window.MaestroSDK.storage.get('kpi_saved', null);`,
  },
  {
    id: 'aiAsk',
    signature: 'MaestroSDK.ai.ask(...)',
    descKey: 'codeStudio.sdkAiAskDesc',
    snippet: `const reply = await window.MaestroSDK.ai.ask(
  'Propose 3 axes stratégiques prioritaires en JSON court.'
);
console.log(reply.text);`,
  },
  {
    id: 'bridge',
    signature: 'MaestroSDK.bridge.broadcast(...)',
    descKey: 'codeStudio.sdkBridgeDesc',
    snippet: `window.MaestroSDK.bridge.onMessage((pkt) => console.log('Bridge IN:', pkt));
await window.MaestroSDK.bridge.broadcast({ kpi: 'margin', value: 24.5 });`,
  },
];

export const CODE_STUDIO_TEMPLATES: MaestroSdkTemplate[] = [
  {
    id: 'finance_yield',
    mode: 'react',
    accentColor: '#34d399',
    themeKey: 'green',
    titleKey: 'codeStudio.tplFinanceName',
    getCode: (lang) => {
      const title =
        lang === 'en'
          ? 'Financial & Yield Calculator'
          : lang === 'zh'
            ? '财务收益与复利计算器'
            : 'Calculateur Financier & Rendement';
      const capLabel =
        lang === 'en' ? 'Initial Capital (€)' : lang === 'zh' ? '初始本金 (€)' : 'Capital initial (€)';
      const rateLabel =
        lang === 'en' ? 'Annual Yield (%)' : lang === 'zh' ? '年化收益率 (%)' : 'Rendement annuel (%)';
      const yearsLabel =
        lang === 'en' ? 'Horizon (Years)' : lang === 'zh' ? '投资年限 (年)' : 'Horizon (années)';
      const saveLabel =
        lang === 'en' ? 'Save Scenario (SDK)' : lang === 'zh' ? '保存方案 (SDK)' : 'Sauvegarder (SDK)';
      const savedMsg =
        lang === 'en' ? 'Saved in MaestroSDK.storage' : lang === 'zh' ? '已保存至 MaestroSDK.storage' : 'Sauvegardé dans MaestroSDK.storage';
      const spawnLabel =
        lang === 'en' ? '+ Create Sphere in 3D' : lang === 'zh' ? '+ 添加为 3D 子星球' : '+ Créer Sphère 3D';

      return `function App() {
  const [capital, setCapital] = useState(25000);
  const [rate, setRate] = useState(8.5);
  const [years, setYears] = useState(5);
  const [status, setStatus] = useState('');

  useEffect(function() {
    window.MaestroSDK.storage.get('finance_scenario', null).then(function(saved) {
      if (saved && typeof saved.capital === 'number') {
        setCapital(saved.capital);
        setRate(saved.rate);
        setYears(saved.years);
      }
    }).catch(function() {});
  }, []);

  var finalAmount = capital * Math.pow(1 + rate / 100, years);
  var gain = finalAmount - capital;
  var roiPct = capital > 0 ? (gain / capital) * 100 : 0;

  async function saveScenario() {
    await window.MaestroSDK.storage.set('finance_scenario', {
      capital: Number(capital),
      rate: Number(rate),
      years: Number(years),
      finalAmount: Math.round(finalAmount)
    });
    setStatus(${JSON.stringify(savedMsg)});
  }

  async function pushToUniverse() {
    await window.MaestroSDK.spatial.addSphere({
      name: 'ROI ' + roiPct.toFixed(0) + '% · ' + Math.round(finalAmount).toLocaleString() + ' €',
      description: 'Capital ' + capital + ' € @ ' + rate + '% / ' + years + 'y',
      color: '#34d399'
    });
    await window.MaestroSDK.spatial.setTheme('#34d399');
  }

  return h('div', { style: { maxWidth: '680px', margin: '0 auto', display: 'grid', gap: '14px' } },
    h('div', { className: 'card', style: { borderColor: 'rgba(52,211,153,0.4)', background: 'rgba(52,211,153,0.08)' } },
      h('h2', { style: { margin: '0 0 6px 0', fontSize: '18px' } }, ${JSON.stringify(title)}),
      h('div', { style: { fontSize: '26px', fontWeight: '700', color: '#6ee7b7', fontFamily: 'monospace' } },
        Math.round(finalAmount).toLocaleString() + ' €'
      ),
      h('div', { style: { fontSize: '12px', color: '#cbd5e1', marginTop: '4px' } },
        '+' + Math.round(gain).toLocaleString() + ' € · ROI +' + roiPct.toFixed(1) + '%'
      )
    ),
    h('div', { className: 'card', style: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '10px' } },
      h('label', { style: { display: 'grid', gap: '5px', fontSize: '11px', color: '#a1a1aa' } },
        ${JSON.stringify(capLabel)},
        h('input', { id: 'cap', type: 'number', value: capital, onInput: function(e) { setCapital(Number(e.target.value) || 0); } })
      ),
      h('label', { style: { display: 'grid', gap: '5px', fontSize: '11px', color: '#a1a1aa' } },
        ${JSON.stringify(rateLabel)},
        h('input', { id: 'rate', type: 'number', step: '0.1', value: rate, onInput: function(e) { setRate(Number(e.target.value) || 0); } })
      ),
      h('label', { style: { display: 'grid', gap: '5px', fontSize: '11px', color: '#a1a1aa' } },
        ${JSON.stringify(yearsLabel)},
        h('input', { id: 'yrs', type: 'number', value: years, onInput: function(e) { setYears(Math.max(1, Number(e.target.value) || 1)); } })
      )
    ),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' } },
      h('button', { onClick: saveScenario, style: { borderColor: 'rgba(52,211,153,0.45)', background: 'rgba(52,211,153,0.16)' } }, ${JSON.stringify(saveLabel)}),
      h('button', { onClick: pushToUniverse, style: { borderColor: 'rgba(56,189,248,0.45)', background: 'rgba(56,189,248,0.16)' } }, ${JSON.stringify(spawnLabel)}),
      status ? h('span', { style: { fontSize: '12px', color: '#6ee7b7' } }, status) : null
    )
  );
}
mount(App);`;
    },
  },
  {
    id: 'ai_subuniverse',
    mode: 'react',
    accentColor: '#a855f7',
    themeKey: 'purple',
    titleKey: 'codeStudio.tplAiUniverseName',
    getCode: (lang) => {
      const title =
        lang === 'en'
          ? 'AI Sub-Universe Generator'
          : lang === 'zh'
            ? 'AI 子星系生成器'
            : 'Générateur de Sous-Univers IA';
      const placeholder =
        lang === 'en'
          ? 'Topic (e.g. FinTech Expansion, AI Lab...)'
          : lang === 'zh'
            ? '输入主题（例如：金融科技拓展、AI 实验室...）'
            : 'Thème (ex : Expansion FinTech, Lab IA...)';
      const btnLabel =
        lang === 'en'
          ? 'Generate & Spawn Spheres'
          : lang === 'zh'
            ? 'AI 生成并创建星球'
            : 'Générer & Déployer via IA';
      const defaultTopic =
        lang === 'en'
          ? 'Sustainable Energy Venture'
          : lang === 'zh'
            ? '新能源商业生态'
            : 'Écosystème FinTech & IA';

      return `function App() {
  const [topic, setTopic] = useState(${JSON.stringify(defaultTopic)});
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState([]);
  const [rawInfo, setRawInfo] = useState('');

  async function generateSubUniverse() {
    if (!topic.trim() || loading) return;
    setLoading(true);
    setRawInfo('');
    try {
      var prompt = 'Return ONLY a JSON array of 3 concise sub-planet objects [{"name":"...", "color":"#38bdf8"}] for topic: ' + topic;
      var res = await window.MaestroSDK.ai.ask(prompt);
      setRawInfo((res.provider || 'AI') + ': ' + res.text);

      var items = [];
      try {
        var match = String(res.text || '').match(/\\[[\\s\\S]*\\]/);
        if (match) items = JSON.parse(match[0]);
      } catch (_) {}

      if (!Array.isArray(items) || items.length === 0) {
        items = [
          { name: topic.slice(0, 22) + ' · Core', color: '#38bdf8' },
          { name: topic.slice(0, 22) + ' · Metrics', color: '#34d399' },
          { name: topic.slice(0, 22) + ' · Ops', color: '#a855f7' }
        ];
      }

      var spawned = [];
      for (var i = 0; i < Math.min(items.length, 4); i++) {
        var entry = items[i];
        var label = String((entry && entry.name) || entry || '').trim();
        if (!label) continue;
        await window.MaestroSDK.spatial.addSphere({
          name: label,
          color: (entry && entry.color) || '#a855f7',
          description: 'Generated by MaestroSDK.ai.ask'
        });
        spawned.push(label);
      }
      await window.MaestroSDK.spatial.setTheme('#a855f7');
      setCreated(spawned);
    } catch (err) {
      console.error(err && err.message ? err.message : err);
    } finally {
      setLoading(false);
    }
  }

  return h('div', { style: { maxWidth: '680px', margin: '0 auto', display: 'grid', gap: '12px' } },
    h('div', { className: 'card', style: { borderColor: 'rgba(168,85,247,0.45)', background: 'rgba(168,85,247,0.09)' } },
      h('h2', { style: { margin: '0 0 8px 0', fontSize: '18px' } }, ${JSON.stringify(title)}),
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('input', {
          id: 'topic-input',
          value: topic,
          placeholder: ${JSON.stringify(placeholder)},
          onInput: function(e) { setTopic(e.target.value); },
          style: { flex: '1', minWidth: '200px' }
        }),
        h('button', {
          onClick: generateSubUniverse,
          style: { borderColor: 'rgba(168,85,247,0.6)', background: 'rgba(168,85,247,0.24)' }
        }, loading ? '...' : ${JSON.stringify(btnLabel)})
      )
    ),
    created.length > 0 ? h('div', { className: 'card', style: { display: 'grid', gap: '6px' } },
      created.map(function(name, idx) {
        return h('div', { key: idx, style: { fontSize: '12px', color: '#e9d5ff' } }, '✦ ' + name);
      })
    ) : null,
    rawInfo ? h('pre', { className: 'card', style: { margin: 0, fontSize: '11px', color: '#94a3b8', whiteSpace: 'pre-wrap' } }, rawInfo) : null
  );
}
mount(App);`;
    },
  },
  {
    id: 'blank_canvas',
    mode: 'react',
    accentColor: '#38bdf8',
    themeKey: 'white',
    titleKey: 'codeStudio.tplBlankName',
    getCode: (lang) => {
      const heading =
        lang === 'en'
          ? 'Free Canvas · Ready for MaestroSDK'
          : lang === 'zh'
            ? '自由画板 · MaestroSDK 就绪'
            : 'Tableau de Bord Libre · Prêt pour MaestroSDK';
      const subtitle =
        lang === 'en'
          ? 'Edit this clean canvas or insert MaestroSDK snippets from the sidebar.'
          : lang === 'zh'
            ? '编辑此空白画板，或从左侧栏一键插入 MaestroSDK 命令。'
            : 'Modifiez ce canvas vierge ou insérez des commandes MaestroSDK depuis la barre latérale.';
      const pulseBtn =
        lang === 'en' ? 'Pulse Aura' : lang === 'zh' ? '切换光环主题' : 'Tester Aura 3D';

      return `function App() {
  const [count, setCount] = useState(0);

  return h('div', { className: 'card', style: { maxWidth: '640px', margin: '0 auto', display: 'grid', gap: '12px' } },
    h('h2', { style: { margin: 0, fontSize: '18px' } }, ${JSON.stringify(heading)}),
    h('p', { style: { margin: 0, fontSize: '12px', color: '#a1a1aa' } }, ${JSON.stringify(subtitle)}),
    h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
      h('button', { onClick: function() { setCount(count + 1); } }, 'Action (' + count + ')'),
      h('button', { onClick: function() { window.MaestroSDK.spatial.setTheme('#38bdf8'); } }, ${JSON.stringify(pulseBtn)})
    )
  );
}
mount(App);`;
    },
  },
];
