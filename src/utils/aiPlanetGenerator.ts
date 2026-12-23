import type {
  CustomModuleCodeMode,
  CustomSphereModule,
  LangCode,
} from '../types/maestro';
import {
  buildAiRequestHeaders,
  callBrowserOllamaJson,
  isDirectBrowserProvider,
  loadAiConfig,
} from './aiProviderConfig';
import { finishAiLog, startAiLog } from './aiTelemetryLog';

interface GeneratedPlanetPayload {
  name?: string;
  role?: string;
  accentColor?: string;
  themeKey?: 'white' | 'red' | 'green' | 'purple';
  mode?: CustomModuleCodeMode;
  code?: string;
}

function buildAutonomousPlanetFallback(
  prompt: string,
  preferredMode: CustomModuleCodeMode,
  lang: LangCode
): {
  module: CustomSphereModule;
  role: string;
} {
  const lower = prompt.toLowerCase();
  const isCrypto = /crypto|btc|bitcoin|eth|trading|bourse|stock|coin|wallet/i.test(lower);
  const isFinance = /finance|budget|cash|marge|roi|tva|compta|revenu|cost|profit/i.test(lower);

  const cleanTitle =
    prompt
      .replace(/^(créer?|générer?|fais|build|create|make|生成)\s+(un|une|le|la|a|an)?\s*/i, '')
      .trim()
      .slice(0, 42) || (lang === 'en' ? 'AI Orbit Widget' : lang === 'zh' ? 'AI 轨道组件' : 'Planète IA');

  const accentColor = isCrypto ? '#fbbf24' : isFinance ? '#34d399' : '#38bdf8';
  const themeKey: CustomSphereModule['themeKey'] = isCrypto
    ? 'red'
    : isFinance
      ? 'green'
      : 'purple';

  let code = '';
  if (preferredMode === 'react') {
    if (isCrypto) {
      code = `function App() {
  const [btcQty, setBtcQty] = useState(0.45);
  const [btcPrice, setBtcPrice] = useState(86420);
  const [series, setSeries] = useState([82100, 83400, 82950, 84600, 85120, 84900, 86420]);

  function simulateTick() {
    var delta = Math.round((Math.random() - 0.46) * 1400);
    var next = Math.max(42000, btcPrice + delta);
    setBtcPrice(next);
    setSeries(series.slice(1).concat(next));
  }

  var minV = Math.min.apply(null, series) - 400;
  var maxV = Math.max.apply(null, series) + 400;
  var span = Math.max(1, maxV - minV);
  var pts = series.map(function(v, i) {
    var x = Math.round((i / Math.max(1, series.length - 1)) * 400);
    var y = Math.round(125 - ((v - minV) / span) * 105);
    return x + ',' + y;
  }).join(' ');

  var totalUsd = Math.round(btcQty * btcPrice);

  return h('div', { className: 'card', style: { maxWidth: '660px', margin: '0 auto' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' } },
      h('div', null,
        h('div', { style: { fontSize: '11px', color: '#fbbf24', letterSpacing: '0.12em' } }, 'LIVE CRYPTO TELEMETRY'),
        h('h2', { style: { margin: '2px 0 0', fontSize: '20px' } }, 'BTC / USD — $' + btcPrice.toLocaleString())
      ),
      h('button', { onClick: simulateTick }, '↻ Simuler Tick')
    ),
    h('svg', { viewBox: '0 0 400 135', style: { width: '100%', height: '135px', background: 'rgba(255,255,255,0.02)', borderRadius: '10px', marginBottom: '14px' } },
      h('polyline', { fill: 'none', stroke: '#fbbf24', strokeWidth: '3', points: pts })
    ),
    h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'center' } },
      h('div', null,
        h('div', { style: { fontSize: '11px', color: '#94a3b8', marginBottom: '4px' } }, 'Quantité détenue (BTC)'),
        h('input', {
          type: 'number',
          step: '0.05',
          value: String(btcQty),
          onInput: function(e) { setBtcQty(Math.max(0, Number(e.target.value) || 0)); }
        })
      ),
      h('div', { style: { padding: '12px', borderRadius: '10px', background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.3)' } },
        h('div', { style: { fontSize: '11px', color: '#a7f3d0' } }, 'Valorisation Portefeuille'),
        h('div', { style: { fontSize: '20px', fontWeight: '700', color: '#34d399' } }, '$' + totalUsd.toLocaleString())
      )
    )
  );
}
mount(App);`;
    } else {
      code = `function App() {
  const [metricA, setMetricA] = useState(120);
  const [metricB, setMetricB] = useState(85);
  const [items, setItems] = useState([
    { id: 1, label: 'Axe principal activé', score: 92 },
    { id: 2, label: 'Simulation temps réel', score: 78 }
  ]);
  const [draft, setDraft] = useState('');

  function addItem() {
    if (!draft.trim()) return;
    setItems(items.concat({ id: Date.now(), label: draft.trim(), score: Math.round((metricA + metricB) / 2) }));
    setDraft('');
  }

  var ratio = metricB > 0 ? Math.round((metricA / (metricA + metricB)) * 100) : 50;

  return h('div', { className: 'card', style: { maxWidth: '660px', margin: '0 auto' } },
    h('div', { style: { fontSize: '11px', color: '#38bdf8', letterSpacing: '0.12em', marginBottom: '4px' } }, 'MAESTRO AI PLANET'),
    h('h2', { style: { margin: '0 0 12px', fontSize: '19px' } }, ${JSON.stringify(cleanTitle)}),
    h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' } },
      h('label', { style: { fontSize: '11px', color: '#94a3b8' } }, 'Paramètre A (' + metricA + ')',
        h('input', { type: 'number', value: String(metricA), onInput: function(e) { setMetricA(Number(e.target.value) || 0); }, style: { marginTop: '4px' } })
      ),
      h('label', { style: { fontSize: '11px', color: '#94a3b8' } }, 'Paramètre B (' + metricB + ')',
        h('input', { type: 'number', value: String(metricB), onInput: function(e) { setMetricB(Number(e.target.value) || 0); }, style: { marginTop: '4px' } })
      )
    ),
    h('div', { style: { padding: '12px', borderRadius: '10px', background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.3)', marginBottom: '12px' } },
      'Indice de performance pondéré : ',
      h('strong', { style: { color: '#38bdf8' } }, ratio + '%'),
      ' · Net: ',
      h('strong', null, String(metricA - metricB))
    ),
    h('div', { style: { display: 'flex', gap: '8px', marginBottom: '10px' } },
      h('input', { value: draft, placeholder: 'Ajouter un jalon ou indicateur...', onInput: function(e) { setDraft(e.target.value); }, style: { flex: '1' } }),
      h('button', { onClick: addItem }, '+ Ajouter')
    ),
    h('div', { style: { display: 'grid', gap: '6px' } },
      items.map(function(it) {
        return h('div', { key: it.id, style: { display: 'flex', justifyContent: 'space-between', padding: '8px 10px', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', fontSize: '12px' } },
          h('span', null, it.label),
          h('strong', { style: { color: '#34d399' } }, it.score + ' pts')
        );
      })
    )
  );
}
mount(App);`;
    }
  } else {
    const safeHeading = cleanTitle
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const safeAccentColor = /^#[0-9a-fA-F]{3,8}$/.test(accentColor)
      ? accentColor
      : '#38bdf8';
    code = `<div style="max-width:680px;margin:0 auto;display:grid;gap:14px;">
  <div style="padding:18px;border-radius:14px;border:1px solid ${safeAccentColor}55;background:rgba(255,255,255,0.03);">
    <div style="font-size:10px;letter-spacing:0.14em;color:${safeAccentColor};text-transform:uppercase;">MAESTRO PLANET ENGINE</div>
    <h2 style="margin:6px 0 4px;font-size:20px;color:#fff;">${safeHeading}</h2>
    <p style="margin:0;font-size:12px;color:#94a3b8;">Module interactif autonome exécuté en sandbox isolée.</p>
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
    <label style="display:flex;flex-direction:column;gap:6px;font-size:12px;color:#94a3b8;">
      Entrée / Volume
      <input id="inpA" type="number" value="${isCrypto ? 86420 : 12500}" style="padding:10px;border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:#0f172a;color:#fff;" />
    </label>
    <label style="display:flex;flex-direction:column;gap:6px;font-size:12px;color:#94a3b8;">
      Coefficient / Part
      <input id="inpB" type="number" step="0.1" value="${isCrypto ? 0.5 : 1.2}" style="padding:10px;border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:#0f172a;color:#fff;" />
    </label>
  </div>
  <svg id="chart" viewBox="0 0 420 110" style="width:100%;height:110px;border-radius:10px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.08);">
    <polyline id="line" fill="none" stroke="${safeAccentColor}" stroke-width="3" points="10,85 80,68 150,74 220,46 290,52 360,28 410,20" />
  </svg>
  <div id="res" style="padding:14px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.12);font-family:monospace;font-size:14px;color:#e2e8f0;"></div>
</div>
<script>
  const a = document.getElementById('inpA');
  const b = document.getElementById('inpB');
  const res = document.getElementById('res');
  const line = document.getElementById('line');
  function calc() {
    const va = Number(a.value || 0);
    const vb = Number(b.value || 0);
    const total = va * vb;
    res.textContent = '';
    res.appendChild(document.createTextNode('Projection calculée : '));
    const valEl = document.createElement('strong');
    valEl.style.color = '${safeAccentColor}';
    valEl.textContent = Number.isFinite(total) ? total.toLocaleString() : '0';
    res.appendChild(valEl);
    const baseY = Math.max(18, Math.min(92, 95 - (vb * 12)));
    line.setAttribute('points', '10,90 85,' + (baseY + 12) + ' 165,' + (baseY + 4) + ' 245,' + baseY + ' 330,' + Math.max(14, baseY - 12) + ' 410,' + Math.max(10, baseY - 20));
  }
  a.addEventListener('input', calc);
  b.addEventListener('input', calc);
  calc();
</script>`;
  }

  const now = new Date().toISOString();
  return {
    module: {
      id: `ai_planet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanTitle,
      themeKey,
      accentColor,
      mode: preferredMode,
      code,
      promptOrigin: prompt.trim(),
      createdAt: now,
      updatedAt: now,
    },
    role: prompt.trim().slice(0, 120),
  };
}

export async function generateAiPlanetFromPrompt(
  prompt: string,
  preferredMode: CustomModuleCodeMode = 'react',
  lang: LangCode = 'fr'
): Promise<{
  module: CustomSphereModule;
  role: string;
  generatedBy: 'ai' | 'local';
}> {
  const cleanPrompt = prompt.trim();
  const cfg = loadAiConfig();
  const startedAt = performance.now();

  if (isDirectBrowserProvider()) {
    const sysPrompt =
      preferredMode === 'react'
        ? `Return strictly JSON { "name": string, "role": string, "accentColor": "#hex", "themeKey": "white"|"red"|"green"|"purple", "mode": "react", "code": string } using h(), useState(), useEffect(), mount(App) without JSX.`
        : `Return strictly JSON { "name": string, "role": string, "accentColor": "#hex", "themeKey": "white"|"red"|"green"|"purple", "mode": "html", "code": string } with self-contained HTML+CSS+JS.`;
    try {
      const payload = await callBrowserOllamaJson<GeneratedPlanetPayload>(
        sysPrompt,
        `Build an interactive dark-theme widget for MAESTRO OS (${lang}): ${cleanPrompt}`
      );
      if (payload?.code && payload.code.trim()) {
        const now = new Date().toISOString();
        return {
          module: {
            id: `ai_planet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: (payload.name || cleanPrompt).slice(0, 56),
            themeKey: payload.themeKey || 'purple',
            accentColor:
              payload.accentColor && /^#[0-9a-f]{6}$/i.test(payload.accentColor)
                ? payload.accentColor
                : '#38bdf8',
            mode: payload.mode === 'html' ? 'html' : preferredMode,
            code: payload.code,
            promptOrigin: cleanPrompt,
            createdAt: now,
            updatedAt: now,
          },
          role: (payload.role || cleanPrompt).slice(0, 120),
          generatedBy: 'ai',
        };
      }
    } catch {
      // Fallback below
    }
  } else {
    const logId = startAiLog({
      source: 'planet-gen',
      provider: cfg.provider,
      model: cfg.model,
      temperature: cfg.temperature ?? 0.35,
      executionPath: 'server-proxy',
      systemPrompt: `POST /api/ai/generate-planet (mode=${preferredMode}, lang=${lang})`,
      userPrompt: cleanPrompt,
    });

    try {
      const resp = await fetch('/api/ai/generate-planet', {
        method: 'POST',
        headers: buildAiRequestHeaders(),
        body: JSON.stringify({
          prompt: cleanPrompt,
          mode: preferredMode,
          lang,
          temperature: cfg.temperature ?? 0.35,
        }),
      });

      const json = (await resp.json().catch(() => null)) as {
        available?: boolean;
        reason?: string;
        error?: string;
        planet?: GeneratedPlanetPayload;
      } | null;

      if (resp.ok && json?.available && json.planet?.code) {
        const p = json.planet;
        const planetCode = p.code ?? '';
        const now = new Date().toISOString();
        finishAiLog(logId, {
          status: 'success',
          rawOutput: planetCode,
          durationMs: Math.round(performance.now() - startedAt),
          containsCode: true,
        });
        return {
          module: {
            id: `ai_planet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: (p.name || cleanPrompt).slice(0, 56),
            themeKey: p.themeKey || 'purple',
            accentColor:
              p.accentColor && /^#[0-9a-f]{6}$/i.test(p.accentColor)
                ? p.accentColor
                : '#38bdf8',
            mode: p.mode === 'html' ? 'html' : preferredMode,
            code: planetCode,
            promptOrigin: cleanPrompt,
            createdAt: now,
            updatedAt: now,
          },
          role: (p.role || cleanPrompt).slice(0, 120),
          generatedBy: 'ai',
        };
      }

      const fallback = buildAutonomousPlanetFallback(cleanPrompt, preferredMode, lang);
      finishAiLog(logId, {
        status: 'fallback',
        rawOutput: fallback.module.code,
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: !resp.ok || !json?.available ? json?.error || json?.reason : undefined,
        executionPath: 'autonomous-local',
        containsCode: true,
      });
      return { ...fallback, generatedBy: 'local' };
    } catch (err) {
      const fallback = buildAutonomousPlanetFallback(cleanPrompt, preferredMode, lang);
      finishAiLog(logId, {
        status: 'fallback',
        rawOutput: fallback.module.code,
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: err instanceof Error ? err.message : 'Network error',
        executionPath: 'autonomous-local',
        containsCode: true,
      });
      return { ...fallback, generatedBy: 'local' };
    }
  }

  const localFallback = buildAutonomousPlanetFallback(cleanPrompt, preferredMode, lang);
  return { ...localFallback, generatedBy: 'local' };
}
