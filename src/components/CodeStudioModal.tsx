import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Loader2,
  Play,
  Search,
  Sparkles,
  Terminal,
  WrapText,
  X,
} from 'lucide-react';
import type { LangCode, ProjectData } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { SimpleVocabBanner, VocabularyToggle } from './VocabularyToggle';
import { getCodeStudioVocabHint, useVocabularyMode } from '../utils/vocabularyMode';
import { runSmartAI } from '../utils/aiProviderConfig';
import {
  CODE_FILE_ACCEPT,
  CODE_LANGUAGES,
  computeFoldableRanges,
  detectLanguageFromFilenameOrContent,
  getLanguageMeta,
  getStarterSnippetForLanguage,
  stripTypeScriptTypes,
  tokenizeCodeLine,
  type CodeLanguageId,
} from '../utils/codeLanguageUtils';
import { MaestroSparkIcon } from './MaestroIcons';

export interface HostMaestroSdk {
  spatial: {
    addSphere: (
      input:
        | string
        | {
            name: string;
            role?: string;
            description?: string;
            target?: 'pole' | 'sub';
            poleIdx?: number;
            color?: string;
          }
    ) => unknown;
    setTheme: (themeOrColor: string) => unknown;
    list: () => Array<{
      index: number;
      id: string;
      name: string;
      subCount: number;
      hasCustomCode: boolean;
    }>;
  };
  theme: {
    get: () => string;
    set: (themeOrColor: string) => unknown;
  };
  storage: {
    get: <T = unknown>(key: string, fallback?: T) => T;
    set: (key: string, value: unknown) => boolean;
    remove: (key: string) => void;
    keys: () => string[];
  };
  bridge: {
    send: (targetAppId: string, payload: unknown) => unknown;
    broadcast: (payload: unknown) => unknown;
    onMessage: (callback: (packet: unknown) => void) => () => void;
  };
  ui: {
    injectStyle: (id: string, css: string) => void;
    removeStyle: (id: string) => void;
  };
  ai: {
    ask: (prompt: string, systemHint?: string) => Promise<unknown>;
  };
}

interface TerminalLine {
  id: string;
  kind: 'cmd' | 'out' | 'ok' | 'err' | 'info';
  text: string;
}

interface CodeTab {
  id: string;
  name: string;
  language: CodeLanguageId;
  content: string;
  autoDetected: boolean;
}

type StudioViewTab = 'reader' | 'editor' | 'repl';

interface CodeStudioModalProps {
  isOpen: boolean;
  embedded?: boolean;
  projectData: ProjectData;
  sdk: HostMaestroSdk;
  initialSnippet?: string | null;
  onClose: () => void;
  onResetLocal: () => void;
  onExportLocal: () => void;
}

interface PyodideRuntime {
  setStdout?: (opts: { batched?: (text: string) => void }) => void;
  setStderr?: (opts: { batched?: (text: string) => void }) => void;
  runPythonAsync: (code: string) => Promise<unknown>;
}

declare global {
  interface Window {
    loadPyodide?: (opts?: { indexURL?: string }) => Promise<PyodideRuntime>;
    __maestroPyodide?: PyodideRuntime;
  }
}

const MAX_TERMINAL_LINES = 240;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
  ...args: string[]
) => (...fnArgs: unknown[]) => Promise<unknown>;

function formatReturnValue(value: unknown): string {
  if (value === undefined) return '=> OK';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return String(value);
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

async function ensurePyodideLoaded(): Promise<PyodideRuntime> {
  if (window.__maestroPyodide) return window.__maestroPyodide;
  if (!window.loadPyodide) {
    await new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[data-maestro-pyodide="1"]'
      );
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => reject(new Error('Pyodide CDN unavailable')),
          { once: true }
        );
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.js';
      script.async = true;
      script.dataset.maestroPyodide = '1';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Pyodide CDN unreachable (offline?)'));
      document.head.appendChild(script);
    });
  }
  if (!window.loadPyodide) {
    throw new Error('Pyodide loader failed to initialize.');
  }
  const pyodide = await window.loadPyodide({
    indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/',
  });
  window.__maestroPyodide = pyodide;
  return pyodide;
}

function extractFencedCode(raw: string): { code: string; langHint?: string } | null {
  const m = raw.match(/```([A-Za-z0-9_+#.-]*)\s*\n([\s\S]*?)```/);
  if (!m) return null;
  return {
    langHint: m[1]?.trim().toLowerCase() || undefined,
    code: m[2].trim(),
  };
}

export function CodeStudioModal({
  isOpen,
  embedded = false,
  projectData,
  sdk,
  initialSnippet,
  onClose,
  onResetLocal,
  onExportLocal,
}: CodeStudioModalProps) {
  const { lang, t } = useI18n();
  const { vocabMode } = useVocabularyMode();
  const codeVocabHint = getCodeStudioVocabHint(lang as LangCode, vocabMode);

  // Multi-file tabs state
  const [tabs, setTabs] = useState<CodeTab[]>(() => [
    {
      id: 'tab_main',
      name: 'workspace.ts',
      language: 'typescript',
      content: getStarterSnippetForLanguage('typescript'),
      autoDetected: true,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab_main');
  const [viewTab, setViewTab] = useState<StudioViewTab>('reader');

  // Window / editor visual options
  const [isExpanded, setIsExpanded] = useState(true);
  const [isMinimized, setIsMinimized] = useState(false);
  const [wordWrap, setWordWrap] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Folding & In-file Search
  const [foldedStarts, setFoldedStarts] = useState<Record<number, boolean>>({});
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  // Output Console / Preview & REPL
  const [lines, setLines] = useState<TerminalLine[]>(() => [
    {
      id: 'boot_1',
      kind: 'info',
      text: t('terminal.welcomeLine'),
    },
  ]);
  const [replInput, setReplInput] = useState('');
  const [running, setRunning] = useState(false);
  const [pyodideLoading, setPyodideLoading] = useState(false);
  const [htmlPreviewSrcDoc, setHtmlPreviewSrcDoc] = useState<string | null>(null);
  const [markdownPreviewText, setMarkdownPreviewText] = useState<string | null>(null);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState(-1);

  // Mozart AI Code Assistant Drawer
  const [mozartOpen, setMozartOpen] = useState(false);
  const [mozartLoading, setMozartLoading] = useState(false);
  const [mozartConvertTarget, setMozartConvertTarget] =
    useState<CodeLanguageId>('python');
  const [mozartResult, setMozartResult] = useState<string | null>(null);
  const [mozartEngineLabel, setMozartEngineLabel] = useState<string | null>(null);
  const [mozartTargetTabLang, setMozartTargetTabLang] =
    useState<CodeLanguageId>('python');

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const replInputRef = useRef<HTMLTextAreaElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const activeTab = useMemo(
    () => tabs.find((tb) => tb.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  // Sync incoming initialSnippet (e.g. from "Debug in Studio" or sphere custom snippet)
  useEffect(() => {
    if (!isOpen) return;
    setIsMinimized(false);
    if (initialSnippet && initialSnippet.trim()) {
      const trimmed = initialSnippet.trim();
      const detected = detectLanguageFromFilenameOrContent(null, trimmed);
      const ext = getLanguageMeta(detected).extension;
      const newId = `tab_init_${Date.now()}`;
      setTabs((prev) => {
        const exists = prev.some((p) => p.content.trim() === trimmed);
        if (exists) return prev;
        return [
          ...prev,
          {
            id: newId,
            name: `snippet.${ext}`,
            language: detected,
            content: trimmed,
            autoDetected: true,
          },
        ];
      });
      setActiveTabId(newId);
      setViewTab(trimmed.includes('MaestroSDK') ? 'repl' : 'reader');
      if (trimmed.includes('MaestroSDK')) {
        setReplInput(trimmed);
      }
    }
  }, [isOpen, embedded, initialSnippet]);

  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines, isOpen, embedded, isMinimized]);

  // Reset folds on tab change
  useEffect(() => {
    setFoldedStarts({});
  }, [activeTabId]);

  const codeLines = useMemo(
    () => (activeTab?.content || '').split(/\r?\n/),
    [activeTab?.content]
  );

  const foldableRanges = useMemo(
    () => computeFoldableRanges(codeLines, activeTab?.language || 'plaintext'),
    [codeLines, activeTab?.language]
  );

  const foldMap = useMemo(() => {
    const map = new Map<number, { startLine: number; endLine: number; label: string }>();
    for (const r of foldableRanges) {
      if (!map.has(r.startLine)) {
        map.set(r.startLine, r);
      }
    }
    return map;
  }, [foldableRanges]);

  // Compute hidden lines from collapsed folds
  const hiddenLineSet = useMemo(() => {
    const hidden = new Set<number>();
    for (const [startStr, isFolded] of Object.entries(foldedStarts)) {
      if (!isFolded) continue;
      const start = Number(startStr);
      const range = foldMap.get(start);
      if (!range) continue;
      for (let ln = range.startLine + 1; ln <= range.endLine; ln++) {
        hidden.add(ln);
      }
    }
    return hidden;
  }, [foldedStarts, foldMap]);

  // In-file search matches
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const list: number[] = [];
    codeLines.forEach((line, idx) => {
      if (line.toLowerCase().includes(q)) {
        list.push(idx);
      }
    });
    return list;
  }, [searchQuery, codeLines]);

  useEffect(() => {
    if (searchMatches.length === 0) {
      setActiveMatchIdx(0);
      return;
    }
    const clamped = activeMatchIdx % searchMatches.length;
    const targetLine = searchMatches[clamped];
    const el = lineRefs.current[targetLine];
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeMatchIdx, searchMatches]);

  // Ctrl/Cmd + F shortcut inside modal
  useEffect(() => {
    if (!isOpen && !embedded) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        window.requestAnimationFrame(() => searchInputRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, embedded]);

  if ((!isOpen && !embedded) || !activeTab) return null;

  function appendLine(kind: TerminalLine['kind'], text: string) {
    setLines((prev) => [
      ...prev.slice(-(MAX_TERMINAL_LINES - 1)),
      {
        id: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind,
        text,
      },
    ]);
  }

  function updateActiveTab(patch: Partial<CodeTab>) {
    setTabs((prev) =>
      prev.map((tb) => (tb.id === activeTab.id ? { ...tb, ...patch } : tb))
    );
  }

  async function importFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    let lastCreatedId: string | null = null;
    for (const file of Array.from(fileList)) {
      try {
        const text = await file.text();
        const detected = detectLanguageFromFilenameOrContent(file.name, text);
        const newId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
        setTabs((prev) => [
          ...prev,
          {
            id: newId,
            name: file.name,
            language: detected,
            content: text,
            autoDetected: true,
          },
        ]);
        lastCreatedId = newId;
        appendLine('info', `Loaded ${file.name} (${getLanguageMeta(detected).label})`);
      } catch (err) {
        appendLine(
          'err',
          `${file.name}: ${err instanceof Error ? err.message : 'Read error'}`
        );
      }
    }
    if (lastCreatedId) {
      setActiveTabId(lastCreatedId);
      setViewTab('reader');
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    void importFiles(e.dataTransfer.files);
  }

  function handleAddNewTab(targetLang: CodeLanguageId = 'python') {
    const meta = getLanguageMeta(targetLang);
    const id = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setTabs((prev) => [
      ...prev,
      {
        id,
        name: `script_${prev.length + 1}.${meta.extension}`,
        language: targetLang,
        content: getStarterSnippetForLanguage(targetLang),
        autoDetected: true,
      },
    ]);
    setActiveTabId(id);
    setViewTab('editor');
  }

  function handleCloseTab(tabId: string) {
    if (tabs.length <= 1) return;
    const idx = tabs.findIndex((tb) => tb.id === tabId);
    const remaining = tabs.filter((tb) => tb.id !== tabId);
    setTabs(remaining);
    if (activeTabId === tabId) {
      const next = remaining[Math.max(0, idx - 1)] || remaining[0];
      if (next) setActiveTabId(next.id);
    }
  }

  async function handleCopyActiveCode() {
    try {
      await navigator.clipboard.writeText(activeTab.content);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  function toggleFold(startLine: number) {
    setFoldedStarts((prev) => ({ ...prev, [startLine]: !prev[startLine] }));
  }

  function foldAll() {
    const next: Record<number, boolean> = {};
    for (const r of foldableRanges) {
      next[r.startLine] = true;
    }
    setFoldedStarts(next);
  }

  function unfoldAll() {
    setFoldedStarts({});
  }

  async function executeActiveFile() {
    const source = activeTab.content.trim();
    if (!source || running) return;
    const meta = getLanguageMeta(activeTab.language);
    setHtmlPreviewSrcDoc(null);
    setMarkdownPreviewText(null);

    if (meta.runnable === 'html') {
      setHtmlPreviewSrcDoc(source);
      appendLine('ok', `=> HTML live preview rendered (${activeTab.name})`);
      return;
    }

    if (meta.runnable === 'json') {
      try {
        const parsed = JSON.parse(source);
        const pretty = JSON.stringify(parsed, null, 2);
        updateActiveTab({ content: pretty });
        appendLine('ok', `=> Valid JSON (${Object.keys(parsed || {}).length} root keys)`);
      } catch (err) {
        appendLine('err', `JSON Error: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    if (meta.runnable === 'markdown') {
      setMarkdownPreviewText(source);
      appendLine('ok', `=> Markdown preview rendered (${activeTab.name})`);
      return;
    }

    if (meta.runnable === 'python') {
      setRunning(true);
      setPyodideLoading(!window.__maestroPyodide);
      appendLine('cmd', `python3 ${activeTab.name}`);
      try {
        const pyodide = await ensurePyodideLoaded();
        setPyodideLoading(false);
        pyodide.setStdout?.({
          batched: (txt) => appendLine('out', txt),
        });
        pyodide.setStderr?.({
          batched: (txt) => appendLine('err', txt),
        });
        const res = await pyodide.runPythonAsync(source);
        if (res !== undefined && res !== null) {
          appendLine('ok', `=> ${String(res)}`);
        } else {
          appendLine('ok', '=> Python execution complete');
        }
      } catch (err) {
        setPyodideLoading(false);
        appendLine(
          'err',
          err instanceof Error
            ? `Python runtime: ${err.message}`
            : 'Python runtime unavailable'
        );
      } finally {
        setRunning(false);
      }
      return;
    }

    if (meta.runnable === 'js') {
      const prepared =
        activeTab.language === 'typescript' || activeTab.language === 'tsx'
          ? stripTypeScriptTypes(source)
          : source;
      await executeReplOrSnippet(prepared, `run ${activeTab.name}`);
      return;
    }

    appendLine(
      'info',
      `${meta.label}: syntax viewer & Mozart analysis active. Use "Analyser / Déboguer avec Mozart" to explain, debug, or convert to JS/Python.`
    );
  }

  async function executeReplOrSnippet(rawSource?: string, displayLabel?: string) {
    const code = (rawSource ?? replInput).trim();
    if (!code || running) return;

    if (!rawSource) {
      setReplInput('');
      setHistoryCursor(-1);
      setCmdHistory((prev) => [code, ...prev.filter((c) => c !== code)].slice(0, 40));
    }
    appendLine('cmd', `maestro@user ~ % ${displayLabel || code}`);

    const lower = code.toLowerCase();
    if (lower === 'clear') {
      setLines([]);
      setHtmlPreviewSrcDoc(null);
      setMarkdownPreviewText(null);
      return;
    }
    if (lower === 'help') {
      appendLine('info', t('terminal.helpText'));
      return;
    }
    if (lower === 'ls') {
      if (projectData.poles.length === 0) {
        appendLine('out', t('terminal.lsEmpty'));
        return;
      }
      const listOutput = projectData.poles
        .map(
          (p, i) =>
            `${String(i).padStart(2, '0')}  ${p.name}  (${p.subSpheres.length} sub${p.customModule ? ' · [custom]' : ''})`
        )
        .join('\n');
      appendLine('out', listOutput);
      return;
    }
    if (lower === 'reset') {
      onResetLocal();
      appendLine('ok', `=> OK · ${t('terminal.resetDone')}`);
      return;
    }
    if (lower === 'export') {
      onExportLocal();
      appendLine('ok', `=> OK · ${t('terminal.exportDone')}`);
      return;
    }

    setRunning(true);
    const localConsole = {
      log: (...args: unknown[]) => {
        appendLine('out', args.map((a) => formatReturnValue(a)).join(' '));
      },
      info: (...args: unknown[]) => {
        appendLine('info', args.map((a) => formatReturnValue(a)).join(' '));
      },
      warn: (...args: unknown[]) => {
        appendLine('info', args.map((a) => formatReturnValue(a)).join(' '));
      },
      error: (...args: unknown[]) => {
        appendLine('err', args.map((a) => formatReturnValue(a)).join(' '));
      },
    };

    try {
      let fn: (...args: unknown[]) => Promise<unknown>;
      const looksSingleExpression =
        !code.includes('\n') &&
        !/\b(const|let|var|function|class|if|for|while|switch|try|throw|return)\b/.test(
          code
        ) &&
        !code.endsWith(';');

      if (looksSingleExpression) {
        try {
          fn = new AsyncFunction('MaestroSDK', 'console', `return (${code});`);
        } catch {
          fn = new AsyncFunction('MaestroSDK', 'console', code);
        }
      } else {
        fn = new AsyncFunction('MaestroSDK', 'console', code);
      }

      const result = await fn(sdk, localConsole);
      appendLine('ok', result === undefined ? '=> OK' : `=> ${formatReturnValue(result)}`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? `${err.name}: ${err.message}`
          : String(err || 'Execution error');
      appendLine('err', msg);
    } finally {
      setRunning(false);
    }
  }

  function handleReplKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void executeReplOrSnippet();
      return;
    }
    if (e.key === 'ArrowUp' && !replInput.includes('\n')) {
      if (cmdHistory.length > 0) {
        e.preventDefault();
        const nextCursor = Math.min(cmdHistory.length - 1, historyCursor + 1);
        setHistoryCursor(nextCursor);
        setReplInput(cmdHistory[nextCursor] || '');
      }
      return;
    }
    if (e.key === 'ArrowDown' && !replInput.includes('\n')) {
      if (historyCursor > 0) {
        e.preventDefault();
        const nextCursor = historyCursor - 1;
        setHistoryCursor(nextCursor);
        setReplInput(cmdHistory[nextCursor] || '');
      } else if (historyCursor === 0) {
        e.preventDefault();
        setHistoryCursor(-1);
        setReplInput('');
      }
    }
  }

  async function runMozartCodeAction(action: 'explain' | 'debug' | 'convert') {
    if (mozartLoading) return;
    setMozartOpen(true);
    setMozartLoading(true);
    setMozartResult(null);
    setMozartTargetTabLang(
      action === 'convert' ? mozartConvertTarget : activeTab.language
    );

    const langName = getLanguageMeta(activeTab.language).label;
    const targetName = getLanguageMeta(mozartConvertTarget).label;
    const responseLang =
      lang === 'en' ? 'English' : lang === 'zh' ? 'Simplified Chinese' : 'French';

    const prompt =
      action === 'explain'
        ? `Analyze and clearly explain this ${langName} code (${activeTab.name}) in ${responseLang}. Highlight architecture, edge cases, complexity, and improvements:\n\n\`\`\`${activeTab.language}\n${activeTab.content.slice(0, 8000)}\n\`\`\``
        : action === 'debug'
          ? `Debug and fix any syntax errors, type issues, edge cases, or performance bugs in this ${langName} code (${activeTab.name}). Reply in ${responseLang} with brief diagnosis + a complete corrected code block:\n\n\`\`\`${activeTab.language}\n${activeTab.content.slice(0, 8000)}\n\`\`\``
          : `Convert this ${langName} code (${activeTab.name}) accurately into idiomatic ${targetName}. Explain key semantic equivalences briefly in ${responseLang} and provide the full converted code inside a fenced code block:\n\n\`\`\`${activeTab.language}\n${activeTab.content.slice(0, 8000)}\n\`\`\``;

    try {
      const res = await runSmartAI(
        prompt,
        'You are Mozart, an elite software engineer and scientific programmer. Be precise, concise, and always return clean, idiomatic code.',
        { lang, source: 'copilot', maxTokens: 2400, temperature: 0.25 }
      );
      if (res.tier === 'algorithmic') {
        const linesCnt = activeTab.content.split(/\r?\n/).length;
        setMozartResult(
          `${langName} · ${linesCnt} lines.\n\nConfigure Gemini, OpenAI, Claude, or Ollama in Cloud Connectors for full AI explanation, bug fixes, and cross-language conversion.\n\n\`\`\`${activeTab.language}\n${activeTab.content}\n\`\`\``
        );
      } else {
        setMozartResult(res.text);
      }
      setMozartEngineLabel(res.providerLabel);
    } finally {
      setMozartLoading(false);
    }
  }

  function openMozartCodeInNewTab() {
    if (!mozartResult) return;
    const extracted = extractFencedCode(mozartResult);
    if (!extracted) return;
    const targetLang = mozartTargetTabLang;
    const ext = getLanguageMeta(targetLang).extension;
    const base = activeTab.name.replace(/\.[^/.]+$/, '');
    const id = `tab_mozart_${Date.now()}`;
    setTabs((prev) => [
      ...prev,
      {
        id,
        name: `${base}_mozart.${ext}`,
        language: targetLang,
        content: extracted.code,
        autoDetected: false,
      },
    ]);
    setActiveTabId(id);
    setViewTab('reader');
  }

  const macMonoStyle = {
    fontFamily:
      "'SF Mono', Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  };

  const activeMeta = getLanguageMeta(activeTab.language);
  const extractedMozartBlock = mozartResult ? extractFencedCode(mozartResult) : null;

  const outerWrapperClass = embedded
    ? 'w-full'
    : 'fixed inset-0 z-55 bg-[#0A0C12]/80 backdrop-blur-md flex items-center justify-center p-3 pt-20 sm:p-5 sm:pt-20';

  const frameClass = embedded
    ? `bg-[#0A0C12]/96 border rounded-2xl shadow-xl flex flex-col overflow-hidden transition-all duration-150 w-full h-[640px] ${
        dragOver ? 'border-sky-400/70 ring-2 ring-sky-400/30' : 'border-white/[0.10]'
      }`
    : `bg-[#0A0C12]/96 border rounded-2xl shadow-[0_28px_80px_rgba(4,6,12,0.8)] flex flex-col overflow-hidden transition-all duration-150 ${
        dragOver ? 'border-sky-400/70 ring-2 ring-sky-400/30' : 'border-white/[0.10]'
      } ${
        isExpanded
          ? 'w-full max-w-6xl h-[calc(100vh-100px)]'
          : 'w-full max-w-4xl h-[600px] max-h-[calc(100vh-110px)]'
      } ${isMinimized ? '!h-auto' : ''}`;

  return (
    <div
      role={embedded ? 'region' : 'dialog'}
      aria-modal={embedded ? undefined : 'true'}
      aria-label={t('codeTerm.title')}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={outerWrapperClass}
    >
      <div className={frameClass}>
        {/* Classic macOS Window Title Bar */}
        <div className="relative h-9 px-3.5 bg-[#0F131C] border-b border-white/[0.08] flex items-center justify-between select-none shrink-0">
          {!embedded ? (
            <div className="flex items-center gap-2 z-10">
              <button
                type="button"
                onClick={onClose}
                aria-label={t('workspace.close')}
                className="w-3 h-3 rounded-full bg-[#FF5F56] border border-[#E0443E] hover:brightness-110 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setIsMinimized((v) => !v)}
                aria-label="Minimize"
                className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-[#DEA123] hover:brightness-110 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  setIsMinimized(false);
                  setIsExpanded((v) => !v);
                }}
                aria-label="Zoom"
                className="w-3 h-3 rounded-full bg-[#27C93F] border border-[#1AAB29] hover:brightness-110 cursor-pointer"
              />
            </div>
          ) : (
            <div className="flex items-center gap-1.5 z-10 text-[11px] font-mono-tabular text-[#94A3B8]">
              <Terminal className="w-3.5 h-3.5 text-slate-200" />
            </div>
          )}

          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span
              style={macMonoStyle}
              className="text-[11px] font-medium text-[#C7D2E6] tracking-tight"
            >
              {t('codeTerm.title')} — {activeTab.name} ·{' '}
              {t('codeTerm.linesCount', { count: codeLines.length })}
            </span>
          </div>

          <div className="flex items-center gap-1.5 z-10">
            <VocabularyToggle variant="compact" />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono-tabular border border-white/[0.10] bg-white/[0.04] hover:bg-white/[0.1] text-[#E2E8F0] cursor-pointer"
            >
              <FolderOpen className="w-3 h-3" />
              <span className="hidden sm:inline">{t('codeTerm.importFile')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={CODE_FILE_ACCEPT}
              className="hidden"
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                void importFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {!isMinimized && (
          <>
            <SimpleVocabBanner hint={codeVocabHint} className="mx-3 mt-2 !py-1.5 !px-3 shrink-0" />
            {/* Multi-File Tab Bar */}
            <div className="bg-[#0F131C]/80 border-b border-white/[0.08] px-3 py-1.5 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
              <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
                {tabs.map((tab) => {
                  const isActive = tab.id === activeTab.id;
                  return (
                    <div
                      key={tab.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular border transition-colors shrink-0 ${
                        isActive
                          ? 'border-white/25 bg-[#161B28] text-[#F5F7FF] font-semibold'
                          : 'border-transparent bg-transparent text-[#94A3B8] hover:bg-white/[0.04] hover:text-[#E2E8F0]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveTabId(tab.id)}
                        className="inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileCode2 className="w-3 h-3 text-sky-300 shrink-0" />
                        <span className="max-w-[140px] truncate">{tab.name}</span>
                      </button>
                      {tabs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleCloseTab(tab.id)}
                          className="text-[#64748B] hover:text-[#F5F7FF] cursor-pointer"
                          aria-label="Close tab"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => handleAddNewTab('python')}
                  title={t('codeTerm.newTab')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-[#94A3B8] hover:text-[#F5F7FF] hover:bg-white/[0.06] cursor-pointer shrink-0"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="hidden md:inline font-mono-tabular text-[10px] text-[#94A3B8]">
                  {activeTab.autoDetected
                    ? t('codeTerm.autoDetected', { lang: activeMeta.label })
                    : activeMeta.label}
                </span>
                <select
                  aria-label={t('codeTerm.languageLabel')}
                  value={activeTab.language}
                  onChange={(e) =>
                    updateActiveTab({
                      language: e.target.value as CodeLanguageId,
                      autoDetected: false,
                    })
                  }
                  className="bg-[#0A0C12] border border-white/[0.12] rounded-md px-2 py-1 text-[11px] font-mono-tabular text-[#E2E8F0] outline-none"
                >
                  {CODE_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Action & View Toolbar */}
            <div className="bg-[#121621]/75 border-b border-white/[0.08] px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
              {/* View Mode Switcher */}
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#0A0C12]/80 border border-white/[0.08]">
                {(
                  [
                    { id: 'reader' as const, label: t('codeTerm.modeReader'), icon: Eye },
                    { id: 'editor' as const, label: t('codeTerm.modeEditor'), icon: Code2 },
                    { id: 'repl' as const, label: t('codeTerm.modeRepl'), icon: Terminal },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = viewTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setViewTab(item.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono-tabular cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#F5F7FF] text-[#05070E] font-semibold'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Reader & Execution Tools */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSearchOpen((v) => !v);
                    window.requestAnimationFrame(() => searchInputRef.current?.focus());
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono-tabular border cursor-pointer ${
                    searchOpen
                      ? 'border-sky-400/50 bg-sky-400/15 text-sky-200'
                      : 'border-white/[0.10] bg-white/[0.03] text-[#E2E8F0] hover:bg-white/[0.08]'
                  }`}
                >
                  <Search className="w-3 h-3" />
                  <span className="hidden sm:inline">Ctrl+F</span>
                </button>

                <button
                  type="button"
                  onClick={() => setWordWrap((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono-tabular border cursor-pointer ${
                    wordWrap
                      ? 'border-sky-400/45 bg-sky-400/12 text-sky-200'
                      : 'border-white/[0.10] bg-white/[0.03] text-[#94A3B8] hover:text-[#E2E8F0]'
                  }`}
                >
                  <WrapText className="w-3 h-3" />
                  <span className="hidden lg:inline">
                    {wordWrap ? t('codeTerm.wrapOn') : t('codeTerm.wrapOff')}
                  </span>
                </button>

                {viewTab === 'reader' && foldableRanges.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={foldAll}
                      className="px-2 py-1 rounded-md text-[11px] font-mono-tabular border border-white/[0.10] bg-white/[0.03] text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                    >
                      {t('codeTerm.foldAll')}
                    </button>
                    <button
                      type="button"
                      onClick={unfoldAll}
                      className="px-2 py-1 rounded-md text-[11px] font-mono-tabular border border-white/[0.10] bg-white/[0.03] text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer"
                    >
                      {t('codeTerm.unfoldAll')}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyActiveCode()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-mono-tabular border border-white/[0.10] bg-white/[0.03] text-[#E2E8F0] hover:bg-white/[0.08] cursor-pointer"
                >
                  {copiedCode ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCode ? t('codeTerm.copied') : t('codeTerm.copyCode')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void runMozartCodeAction('explain')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                    mozartOpen
                      ? 'border-sky-400/50 bg-sky-400/18 text-sky-200'
                      : 'border-sky-400/35 bg-sky-400/10 text-sky-200 hover:bg-sky-400/18'
                  }`}
                >
                  <MaestroSparkIcon size={13} className="text-sky-300" />
                  <span>{t('codeTerm.analyzeMozart')}</span>
                </button>

                <button
                  type="button"
                  disabled={running}
                  onClick={() => void executeActiveFile()}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-semibold bg-[#F5F7FF] text-[#05070E] hover:bg-white disabled:opacity-45 cursor-pointer"
                >
                  {running ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Play className="w-3 h-3" />
                  )}
                  <span>
                    {running ? t('codeTerm.runningCode') : t('codeTerm.runCode')}
                  </span>
                </button>
              </div>
            </div>

            {/* In-File Search Bar */}
            {searchOpen && (
              <div className="bg-[#0F131C] border-b border-white/[0.08] px-3 py-1.5 flex items-center gap-2 shrink-0">
                <Search className="w-3.5 h-3.5 text-[#94A3B8]" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setActiveMatchIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchMatches.length > 0) {
                      e.preventDefault();
                      setActiveMatchIdx((i) => (i + 1) % searchMatches.length);
                    }
                    if (e.key === 'Escape') {
                      setSearchOpen(false);
                    }
                  }}
                  placeholder={t('codeTerm.searchPh')}
                  className="flex-1 bg-transparent text-xs font-mono-tabular text-[#F5F7FF] placeholder:text-[#64748B] outline-none"
                />
                {searchQuery.trim() && (
                  <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
                    {searchMatches.length > 0
                      ? t('codeTerm.matchesCount', {
                          idx: (activeMatchIdx % searchMatches.length) + 1,
                          total: searchMatches.length,
                        })
                      : '0 / 0'}
                  </span>
                )}
                <button
                  type="button"
                  disabled={searchMatches.length === 0}
                  onClick={() =>
                    setActiveMatchIdx(
                      (i) => (i - 1 + searchMatches.length) % Math.max(1, searchMatches.length)
                    )
                  }
                  className="p-1 text-[#94A3B8] hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={searchMatches.length === 0}
                  onClick={() =>
                    setActiveMatchIdx((i) => (i + 1) % Math.max(1, searchMatches.length))
                  }
                  className="p-1 text-[#94A3B8] hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Main Split Body: Code Area (+ Optional Mozart Side Drawer) + Output Console */}
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 flex overflow-hidden">
                {/* Left / Main Code Viewport */}
                <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[#0A0C12]">
                  {viewTab === 'reader' && (
                    <div
                      style={macMonoStyle}
                      className="flex-1 overflow-auto py-3 text-[12.5px] leading-relaxed select-text"
                    >
                      {codeLines.map((ln, idx) => {
                        if (hiddenLineSet.has(idx)) return null;
                        const foldRange = foldMap.get(idx);
                        const isFolded = Boolean(foldedStarts[idx]);
                        const isMatch =
                          searchQuery.trim().length > 0 &&
                          ln.toLowerCase().includes(searchQuery.trim().toLowerCase());
                        const isCurrentMatch =
                          searchMatches.length > 0 &&
                          searchMatches[activeMatchIdx % searchMatches.length] === idx;
                        const tokens = tokenizeCodeLine(ln, activeTab.language);

                        return (
                          <div
                            key={idx}
                            ref={(el) => {
                              lineRefs.current[idx] = el;
                            }}
                            className={`flex items-start px-3 hover:bg-white/[0.03] ${
                              isCurrentMatch
                                ? 'bg-sky-400/18'
                                : isMatch
                                  ? 'bg-sky-400/8'
                                  : ''
                            }`}
                          >
                            {/* Line number + fold trigger */}
                            <div className="w-14 shrink-0 pr-2 flex items-center justify-end gap-1 select-none text-[#64748B] font-mono-tabular tabular-nums text-[11px]">
                              {foldRange ? (
                                <button
                                  type="button"
                                  onClick={() => toggleFold(idx)}
                                  className="text-[#94A3B8] hover:text-[#F5F7FF] cursor-pointer"
                                  aria-label="Toggle fold"
                                >
                                  {isFolded ? (
                                    <ChevronRight className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              ) : (
                                <span className="w-3" />
                              )}
                              <span>{idx + 1}</span>
                            </div>

                            {/* Tokenized Syntax Line */}
                            <div
                              className={`flex-1 min-w-0 ${
                                wordWrap
                                  ? 'whitespace-pre-wrap break-words'
                                  : 'whitespace-pre'
                              }`}
                            >
                              {tokens.map((tok, ti) => (
                                <span key={ti} className={tok.className}>
                                  {tok.text}
                                </span>
                              ))}
                              {isFolded && foldRange && (
                                <button
                                  type="button"
                                  onClick={() => toggleFold(idx)}
                                  className="ml-2 px-1.5 py-0.5 rounded bg-white/[0.07] border border-white/[0.12] text-[10px] text-[#C7D2E6] hover:bg-white/[0.14] cursor-pointer"
                                >
                                  {t('codeTerm.foldedLines', {
                                    count: foldRange.endLine - foldRange.startLine,
                                  })}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {viewTab === 'editor' && (
                    <div
                      style={macMonoStyle}
                      className="flex-1 min-h-0 flex overflow-hidden bg-[#0A0C12]"
                    >
                      <div className="w-12 py-3 pr-2 text-right select-none text-[#64748B] font-mono-tabular tabular-nums text-[11px] leading-relaxed bg-[#0D1018] border-r border-white/[0.06] overflow-hidden">
                        {codeLines.map((_, idx) => (
                          <div key={idx}>{idx + 1}</div>
                        ))}
                      </div>
                      <textarea
                        value={activeTab.content}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateActiveTab({ content: val });
                        }}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoComplete="off"
                        autoCorrect="off"
                        style={macMonoStyle}
                        className={`flex-1 bg-transparent p-3 text-[12.5px] leading-relaxed text-[#E2E8F0] outline-none resize-none ${
                          wordWrap ? 'whitespace-pre-wrap' : 'whitespace-pre overflow-x-auto'
                        }`}
                      />
                    </div>
                  )}

                  {viewTab === 'repl' && (
                    <div className="flex-1 min-h-0 flex flex-col bg-[#0A0C12]">
                      <div className="px-4 py-2 border-b border-white/[0.06] text-[11px] font-mono-tabular text-[#94A3B8]">
                        MaestroSDK REPL — ls · clear · help · reset · export · MaestroSDK.*
                      </div>
                      <div className="flex-1 p-4 flex flex-col justify-end">
                        <div className="border border-white/[0.10] rounded-xl bg-[#0F131C] px-3.5 py-2.5 flex items-start gap-2.5">
                          <span className="text-[12.5px] text-emerald-400 font-medium whitespace-nowrap pt-1 select-none">
                            maestro@user ~ %
                          </span>
                          <textarea
                            ref={replInputRef}
                            rows={
                              replInput.includes('\n')
                                ? Math.min(8, replInput.split('\n').length)
                                : 2
                            }
                            value={replInput}
                            onChange={(e) => setReplInput(e.target.value)}
                            onKeyDown={handleReplKeyDown}
                            spellCheck={false}
                            autoCapitalize="off"
                            autoComplete="off"
                            autoCorrect="off"
                            placeholder={t('terminal.promptPh')}
                            style={macMonoStyle}
                            className="flex-1 bg-transparent text-[12.5px] text-white placeholder:text-zinc-600 outline-none resize-none leading-relaxed pt-0.5"
                          />
                          <button
                            type="button"
                            disabled={!replInput.trim() || running}
                            onClick={() => void executeReplOrSnippet()}
                            className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-white/15 bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 disabled:opacity-35 cursor-pointer shrink-0"
                          >
                            {running ? '...' : t('terminal.runBtn')}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Mozart Code Intelligence Side Panel */}
                {mozartOpen && (
                  <aside className="w-full sm:w-[340px] lg:w-[380px] border-l border-white/[0.08] bg-[#121621]/90 flex flex-col shrink-0 overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F5F7FF]">
                        <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                        <span>Mozart Code</span>
                        {mozartEngineLabel && (
                          <span className="font-mono-tabular text-[10px] text-[#94A3B8]">
                            · {mozartEngineLabel}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setMozartOpen(false)}
                        className="text-[#94A3B8] hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="p-3 border-b border-white/[0.08] space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={mozartLoading}
                          onClick={() => void runMozartCodeAction('explain')}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-white/[0.10] bg-white/[0.04] hover:bg-white/[0.1] text-[#E2E8F0] cursor-pointer"
                        >
                          {t('codeTerm.mozartExplain')}
                        </button>
                        <button
                          type="button"
                          disabled={mozartLoading}
                          onClick={() => void runMozartCodeAction('debug')}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-sky-400/35 bg-sky-400/12 hover:bg-sky-400/20 text-sky-200 cursor-pointer"
                        >
                          {t('codeTerm.mozartDebug')}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <select
                          value={mozartConvertTarget}
                          onChange={(e) =>
                            setMozartConvertTarget(e.target.value as CodeLanguageId)
                          }
                          className="flex-1 bg-[#0A0C12] border border-white/[0.12] rounded-lg px-2 py-1.5 text-[11px] font-mono-tabular text-[#E2E8F0] outline-none"
                        >
                          {CODE_LANGUAGES.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={mozartLoading}
                          onClick={() => void runMozartCodeAction('convert')}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#F5F7FF] text-[#05070E] hover:bg-white cursor-pointer whitespace-nowrap"
                        >
                          {t('codeTerm.mozartConvert')}
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3.5 text-xs text-[#E2E8F0] leading-relaxed space-y-3">
                      {mozartLoading ? (
                        <div className="flex items-center gap-2 text-[#94A3B8]">
                          <Loader2 className="w-4 h-4 animate-spin text-sky-300" />
                          <span>Mozart...</span>
                        </div>
                      ) : mozartResult ? (
                        <>
                          <pre
                            style={macMonoStyle}
                            className="whitespace-pre-wrap break-words text-[11.5px] text-[#E2E8F0]"
                          >
                            {mozartResult}
                          </pre>
                          {extractedMozartBlock && (
                            <button
                              type="button"
                              onClick={openMozartCodeInNewTab}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-semibold border border-emerald-400/40 bg-emerald-400/12 text-emerald-200 hover:bg-emerald-400/20 cursor-pointer"
                            >
                              <FilePlus2 className="w-3.5 h-3.5" />
                              <span>{t('codeTerm.openConvertedTab')}</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <p className="text-[11px] text-[#94A3B8]">
                          {t('codeTerm.analyzeMozart')}
                        </p>
                      )}
                    </div>
                  </aside>
                )}
              </div>

              {/* Bottom Execution Output / Live HTML & Markdown Preview */}
              <div className="h-[190px] border-t border-white/[0.10] bg-[#07090E] flex flex-col shrink-0">
                <div className="px-3.5 py-1.5 border-b border-white/[0.06] flex items-center justify-between text-[10px] font-mono-tabular text-[#94A3B8] uppercase tracking-wider">
                  <span>
                    {pyodideLoading
                      ? t('codeTerm.pyodideLoading')
                      : htmlPreviewSrcDoc
                        ? 'HTML Preview (sandbox)'
                        : markdownPreviewText
                          ? 'Markdown Preview'
                          : 'Output / Console'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLines([]);
                      setHtmlPreviewSrcDoc(null);
                      setMarkdownPreviewText(null);
                    }}
                    className="hover:text-white cursor-pointer"
                  >
                    clear
                  </button>
                </div>

                {htmlPreviewSrcDoc ? (
                  <iframe
                    title="Maestro HTML Sandbox Preview"
                    sandbox="allow-scripts"
                    srcDoc={htmlPreviewSrcDoc}
                    className="flex-1 w-full bg-[#0A0C12] border-0"
                  />
                ) : markdownPreviewText ? (
                  <div className="flex-1 overflow-y-auto px-4 py-3 text-xs text-[#E2E8F0] whitespace-pre-wrap leading-relaxed">
                    {markdownPreviewText}
                  </div>
                ) : (
                  <div
                    ref={scrollRef}
                    style={macMonoStyle}
                    className="flex-1 overflow-y-auto px-4 py-2.5 space-y-1 text-[12px] leading-relaxed text-zinc-200 select-text"
                  >
                    {lines.map((line) => (
                      <pre
                        key={line.id}
                        style={macMonoStyle}
                        className={`m-0 whitespace-pre-wrap break-words ${
                          line.kind === 'cmd'
                            ? 'text-zinc-100 font-medium'
                            : line.kind === 'ok'
                              ? 'text-emerald-400'
                              : line.kind === 'err'
                                ? 'text-rose-400'
                                : line.kind === 'info'
                                  ? 'text-zinc-400'
                                  : 'text-zinc-300'
                        }`}
                      >
                        {line.text}
                      </pre>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
