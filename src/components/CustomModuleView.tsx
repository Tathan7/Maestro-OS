import { useMemo, useState } from 'react';
import { AlertTriangle, Code2, Download, FileCode, RefreshCw } from 'lucide-react';
import type { CustomSphereModule } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  buildSandboxSdkPrelude,
  useMaestroSdkHostBridge,
  type SdkAddSpherePayload,
  type SdkAddSphereResult,
  type SdkConsoleEntry,
} from '../utils/maestroSdkBridge';

export function buildCustomModuleSrcDoc(
  mod: CustomSphereModule,
  channelId = 'maestro_sdk_default'
): string {
  const safeCode = mod.code || '';
  const sdkPrelude = buildSandboxSdkPrelude(channelId);
  if (mod.mode === 'html') {
    // If user wrote a full HTML document, inject MaestroSDK prelude cleanly into <head>
    if (/<html[\s>]/i.test(safeCode) || /<!doctype/i.test(safeCode)) {
      if (/<head[\s>]/i.test(safeCode)) {
        return safeCode.replace(/<head([^>]*)>/i, `<head$1>\n${sdkPrelude}`);
      }
      return `${sdkPrelude}\n${safeCode}`;
    }
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
${sdkPrelude}
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 16px;
    min-height: 100%;
    background: #07080e;
    color: #f4f4f5;
    font-family: -apple-system, BlinkMacSystemFont, "DM Sans", sans-serif;
  }
  a { color: ${mod.accentColor || '#38bdf8'}; }
</style>
</head>
<body>
${safeCode}
</body>
</html>`;
  }

  // Lightweight self-contained React-style runtime (zero external CDN dependency)
  const escapedCode = safeCode.replace(/<\/script>/gi, '<\\/script>');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
${sdkPrelude}
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 16px;
    min-height: 100%;
    background: #07080e;
    color: #f4f4f5;
    font-family: -apple-system, BlinkMacSystemFont, "DM Sans", sans-serif;
  }
  button {
    cursor: pointer;
    border: 1px solid rgba(255,255,255,0.2);
    background: rgba(255,255,255,0.08);
    color: #fff;
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 13px;
  }
  button:hover { background: rgba(255,255,255,0.16); }
  input, select, textarea {
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.16);
    color: #fff;
    border-radius: 8px;
    padding: 7px 10px;
    font-size: 13px;
  }
  .card {
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 12px;
    padding: 16px;
  }
</style>
</head>
<body>
<div id="root"></div>
<script>
(function() {
  var hooks = [];
  var hookIdx = 0;
  var rootEl = document.getElementById('root');
  var activeComp = null;

  function h(type, props) {
    var children = [];
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (Array.isArray(c)) {
        for (var j = 0; j < c.length; j++) children.push(c[j]);
      } else if (c !== null && c !== undefined && c !== false && c !== true) {
        children.push(c);
      }
    }
    return { type: type, props: props || {}, children: children };
  }

  function renderNode(vnode) {
    if (vnode === null || vnode === undefined || typeof vnode === 'boolean') {
      return document.createTextNode('');
    }
    if (typeof vnode === 'string' || typeof vnode === 'number') {
      return document.createTextNode(String(vnode));
    }
    if (typeof vnode.type === 'function') {
      return renderNode(vnode.type(Object.assign({}, vnode.props, { children: vnode.children })));
    }
    var SVG_TAGS = { svg:1, path:1, circle:1, rect:1, line:1, polyline:1, polygon:1, g:1, text:1, defs:1, linearGradient:1, stop:1 };
    var el = SVG_TAGS[vnode.type]
      ? document.createElementNS('http://www.w3.org/2000/svg', vnode.type)
      : document.createElement(vnode.type);
    var props = vnode.props || {};
    Object.keys(props).forEach(function(k) {
      if (k === 'children' || k === 'key') return;
      if (k === 'style' && typeof props[k] === 'object') {
        Object.assign(el.style, props[k]);
      } else if (k === 'className') {
        if (SVG_TAGS[vnode.type]) el.setAttribute('class', props[k]);
        else el.className = props[k];
      } else if (k.indexOf('on') === 0 && typeof props[k] === 'function') {
        var evt = k.slice(2).toLowerCase();
        if (evt === 'change' && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) evt = 'input';
        el.addEventListener(evt, props[k]);
      } else if (k === 'value' && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) {
        el.value = props[k];
      } else {
        el.setAttribute(k, String(props[k]));
      }
    });
    (vnode.children || []).forEach(function(child) {
      el.appendChild(renderNode(child));
    });
    return el;
  }

  var pendingEffects = [];

  function depsChanged(prev, next) {
    if (!prev || !next) return true;
    if (prev.length !== next.length) return true;
    for (var i = 0; i < next.length; i++) {
      if (prev[i] !== next[i]) return true;
    }
    return false;
  }

  function useState(init) {
    var idx = hookIdx++;
    if (!(idx in hooks)) {
      hooks[idx] = typeof init === 'function' ? init() : init;
    }
    var setState = function(next) {
      hooks[idx] = typeof next === 'function' ? next(hooks[idx]) : next;
      rerender();
    };
    return [hooks[idx], setState];
  }

  function useRef(init) {
    var idx = hookIdx++;
    if (!(idx in hooks)) {
      hooks[idx] = { current: init };
    }
    return hooks[idx];
  }

  function useMemo(factory, deps) {
    var idx = hookIdx++;
    var prev = hooks[idx];
    if (!prev || depsChanged(prev.deps, deps)) {
      var val = factory();
      hooks[idx] = { val: val, deps: deps };
      return val;
    }
    return prev.val;
  }

  function useEffect(effect, deps) {
    var idx = hookIdx++;
    var prev = hooks[idx];
    if (!prev || depsChanged(prev.deps, deps)) {
      pendingEffects.push({ idx: idx, effect: effect, deps: deps, cleanup: prev && prev.cleanup });
    }
  }

  function rerender() {
    if (!activeComp) return;
    var activeEl = document.activeElement;
    var focusId = activeEl && activeEl.id ? activeEl.id : null;
    var selStart = activeEl && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;
    var selEnd = activeEl && typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null;

    hookIdx = 0;
    pendingEffects = [];
    var tree = renderNode(activeComp());
    rootEl.innerHTML = '';
    rootEl.appendChild(tree);

    if (focusId) {
      var restored = document.getElementById(focusId);
      if (restored && typeof restored.focus === 'function') {
        restored.focus();
        if (selStart !== null && typeof restored.setSelectionRange === 'function') {
          try { restored.setSelectionRange(selStart, selEnd !== null ? selEnd : selStart); } catch (_) {}
        }
      }
    }

    var effectsToRun = pendingEffects.slice();
    pendingEffects = [];
    effectsToRun.forEach(function(item) {
      if (typeof item.cleanup === 'function') {
        try { item.cleanup(); } catch (_) {}
      }
      var nextCleanup = item.effect();
      hooks[item.idx] = { deps: item.deps, cleanup: typeof nextCleanup === 'function' ? nextCleanup : null };
    });
  }

  function mount(Component) {
    activeComp = Component;
    rerender();
  }

  window.React = {
    createElement: h,
    useState: useState,
    useEffect: useEffect,
    useRef: useRef,
    useMemo: useMemo
  };
  window.h = h;
  window.useState = useState;
  window.useEffect = useEffect;
  window.useRef = useRef;
  window.useMemo = useMemo;
  window.mount = mount;
  window.renderApp = mount;
  window.__maestroGetActiveComp = function() { return activeComp; };
})();
</script>
<script>
${escapedCode}
</script>
<script>
(function() {
  try {
    if (typeof window.__maestroGetActiveComp === 'function' && !window.__maestroGetActiveComp() && typeof App === 'function') {
      window.mount(App);
    }
  } catch (err) {
    var msg = err && err.message ? err.message : String(err);
    console.error(msg);
  }
})();
</script>
</body>
</html>`;
}

export function downloadCustomModuleJson(mod: CustomSphereModule) {
  const payload = {
    schema: 'maestro_custom_module_v1',
    exportedAt: new Date().toISOString(),
    module: mod,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${mod.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'module'}.maestro-module.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCustomModuleJs(mod: CustomSphereModule) {
  const content =
    mod.mode === 'html'
      ? `// MAESTRO OS Custom Sphere (${mod.name})\nexport const htmlTemplate = ${JSON.stringify(mod.code)};\n`
      : `// MAESTRO OS Custom Sphere (${mod.name})\n${mod.code}\n`;
  const blob = new Blob([content], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${mod.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'module'}.js`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface CustomModuleViewProps {
  customModule: CustomSphereModule;
  onEditInStudio: () => void;
  onSdkAddSphere?: (
    payload: SdkAddSpherePayload
  ) => Promise<SdkAddSphereResult> | SdkAddSphereResult;
  onSdkSetTheme?: (
    themeOrColor: string
  ) => Promise<{ ok: boolean; applied: string }> | { ok: boolean; applied: string };
}

export function CustomModuleView({
  customModule,
  onEditInStudio,
  onSdkAddSphere,
  onSdkSetTheme,
}: CustomModuleViewProps) {
  const { t } = useI18n();
  const [runKey, setRunKey] = useState(0);
  const [consoleErrors, setConsoleErrors] = useState<SdkConsoleEntry[]>([]);
  const channelId = useMemo(
    () => `view_${customModule.id}_${Math.random().toString(36).slice(2, 8)}`,
    [customModule.id]
  );
  const srcDoc = useMemo(
    () => buildCustomModuleSrcDoc(customModule, channelId),
    [customModule, channelId]
  );

  useMaestroSdkHostBridge({
    channelId,
    moduleId: customModule.id,
    active: true,
    onAddSphere: onSdkAddSphere,
    onSetTheme: onSdkSetTheme,
    onConsoleEntry: (entry) => {
      if (entry.level === 'error') {
        setConsoleErrors((prev) => [...prev.slice(-9), entry]);
      }
    },
  });

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#05060b]">
      <div className="px-5 py-3 border-b border-white/10 bg-[#07080f] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-3 h-3 rounded-full shrink-0 border border-white/30"
            style={{
              backgroundColor: customModule.accentColor || '#38bdf8',
              boxShadow: `0 0 10px ${customModule.accentColor || '#38bdf8'}`,
            }}
          />
          <span className="text-sm font-semibold text-white truncate">
            {customModule.name}
          </span>
          <span className="font-mono-tabular text-[10px] px-2 py-0.5 rounded border border-white/15 bg-white/[0.04] text-zinc-300 uppercase">
            {customModule.mode === 'react' ? 'React JS' : 'HTML / CSS / JS'}
          </span>
          <span className="hidden sm:inline font-mono-tabular text-[10px] text-emerald-300/90">
            {t('codeStudio.sandboxTag')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setConsoleErrors([]);
              setRunKey((k) => k + 1);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{t('codeStudio.runPreview')}</span>
          </button>

          <button
            type="button"
            onClick={onEditInStudio}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-sky-400/50 bg-sky-400/18 hover:bg-sky-400/28 text-sky-100 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{t('codeStudio.editCode')}</span>
          </button>

          <button
            type="button"
            onClick={() => downloadCustomModuleJson(customModule)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>.JSON</span>
          </button>

          <button
            type="button"
            onClick={() => downloadCustomModuleJs(customModule)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] border border-white/15 bg-white/[0.04] hover:bg-white/12 text-zinc-200 cursor-pointer"
          >
            <FileCode className="w-3 h-3" />
            <span>.JS</span>
          </button>
        </div>
      </div>

      <div className="flex-1 p-3 sm:p-4 overflow-hidden flex flex-col gap-2">
        <div className="w-full flex-1 rounded-xl overflow-hidden border border-white/12 bg-[#07080e] flex flex-col min-h-0">
          <div className="px-3 py-1.5 border-b border-white/10 bg-black/50 flex items-center justify-between gap-2 text-[10px] font-mono-tabular text-zinc-400">
            <span className="inline-flex items-center gap-2">
              <Code2 className="w-3 h-3 text-sky-400" />
              <span>{t('codeStudio.isolatedRuntime')} · MaestroSDK</span>
            </span>
            {consoleErrors.length > 0 && (
              <span className="inline-flex items-center gap-1 text-rose-300">
                <AlertTriangle className="w-3 h-3" />
                <span>
                  {t('codeStudio.consoleErrorsCount', {
                    count: consoleErrors.length,
                  })}
                </span>
              </span>
            )}
          </div>
          <iframe
            key={`${customModule.id}_${runKey}`}
            title={customModule.name}
            sandbox="allow-scripts allow-forms"
            srcDoc={srcDoc}
            className="w-full flex-1 border-0 bg-[#07080e]"
          />
        </div>
      </div>
    </div>
  );
}
