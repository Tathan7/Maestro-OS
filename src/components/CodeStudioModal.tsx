import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { ProjectData } from '../types/maestro';
import { useI18n } from '../i18n/translations';

export interface HostMaestroSdk {
  spatial: {
    addSphere: (input: string | { name: string; role?: string; description?: string; target?: 'pole' | 'sub'; poleIdx?: number; color?: string }) => unknown;
    setTheme: (themeOrColor: string) => unknown;
    list: () => Array<{ index: number; id: string; name: string; subCount: number; hasCustomCode: boolean }>;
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

interface CodeStudioModalProps {
  isOpen: boolean;
  projectData: ProjectData;
  sdk: HostMaestroSdk;
  initialSnippet?: string | null;
  onClose: () => void;
  onResetLocal: () => void;
  onExportLocal: () => void;
}

const MAX_TERMINAL_LINES = 200;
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

export function CodeStudioModal({
  isOpen,
  projectData,
  sdk,
  initialSnippet,
  onClose,
  onResetLocal,
  onExportLocal,
}: CodeStudioModalProps) {
  const { t } = useI18n();
  const [lines, setLines] = useState<TerminalLine[]>(() => [
    {
      id: 'boot_1',
      kind: 'info',
      text: t('terminal.welcomeLine'),
    },
  ]);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setIsMinimized(false);
    if (initialSnippet && initialSnippet.trim()) {
      setInput(initialSnippet);
    }
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [isOpen, initialSnippet]);

  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lines, isOpen, isMinimized]);

  if (!isOpen) return null;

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

  async function executeInput(rawSource?: string) {
    const code = (rawSource ?? input).trim();
    if (!code || running) return;

    setInput('');
    setHistoryCursor(-1);
    setCmdHistory((prev) => [code, ...prev.filter((c) => c !== code)].slice(0, 40));
    appendLine('cmd', `maestro@user ~ % ${code}`);

    const lower = code.toLowerCase();

    if (lower === 'clear') {
      setLines([]);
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
          fn = new AsyncFunction(
            'MaestroSDK',
            'console',
            `return (${code});`
          );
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
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void executeInput();
      return;
    }
    if (e.key === 'ArrowUp' && !input.includes('\n')) {
      if (cmdHistory.length > 0) {
        e.preventDefault();
        const nextCursor = Math.min(cmdHistory.length - 1, historyCursor + 1);
        setHistoryCursor(nextCursor);
        setInput(cmdHistory[nextCursor] || '');
      }
      return;
    }
    if (e.key === 'ArrowDown' && !input.includes('\n')) {
      if (historyCursor > 0) {
        e.preventDefault();
        const nextCursor = historyCursor - 1;
        setHistoryCursor(nextCursor);
        setInput(cmdHistory[nextCursor] || '');
      } else if (historyCursor === 0) {
        e.preventDefault();
        setHistoryCursor(-1);
        setInput('');
      }
    }
  }

  const macMonoStyle = {
    fontFamily:
      "'SF Mono', Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="maestro — zsh — 80×24"
      className="fixed inset-0 z-55 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
    >
      <div
        style={macMonoStyle}
        className={`bg-[#0D0E12] border border-white/15 rounded-xl shadow-[0_28px_80px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden transition-all duration-150 ${
          isExpanded
            ? 'w-full max-w-5xl h-[86vh]'
            : 'w-full max-w-3xl h-[540px] max-h-[82vh]'
        } ${isMinimized ? '!h-auto' : ''}`}
      >
        {/* Classic macOS Window Title Bar */}
        <div className="relative h-9 px-3.5 bg-[#191B22] border-b border-white/10 flex items-center justify-between select-none shrink-0">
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

          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-[12px] font-medium text-zinc-300/90 tracking-tight">
              {isExpanded ? 'maestro — zsh — 120×36' : 'maestro — zsh — 80×24'}
            </span>
          </div>

          <div className="w-14" />
        </div>

        {!isMinimized && (
          <>
            {/* Scrollable Output History */}
            <div
              ref={scrollRef}
              onClick={() => inputRef.current?.focus()}
              className="flex-1 overflow-y-auto px-4 py-3.5 space-y-1.5 text-[12.5px] leading-relaxed text-zinc-200 select-text cursor-text"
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

            {/* Direct Command / JS Prompt Bar */}
            <div className="border-t border-white/10 bg-[#0A0B0F] px-4 py-2.5 flex items-start gap-2.5 shrink-0">
              <span className="text-[12.5px] text-emerald-400 font-medium whitespace-nowrap pt-1 select-none">
                maestro@user ~ %
              </span>
              <textarea
                ref={inputRef}
                rows={input.includes('\n') ? Math.min(8, input.split('\n').length) : 1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                placeholder={t('terminal.promptPh')}
                className="flex-1 bg-transparent text-[12.5px] text-white placeholder:text-zinc-600 outline-none resize-none leading-relaxed pt-0.5"
              />
              <button
                type="button"
                disabled={!input.trim() || running}
                onClick={() => void executeInput()}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-white/15 bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 disabled:opacity-35 cursor-pointer shrink-0"
              >
                {running ? '...' : t('terminal.runBtn')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
