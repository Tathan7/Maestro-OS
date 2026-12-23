import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  componentStack: string;
}

const EMERGENCY_CLEAR_KEYS = [
  'maestro_autosave_v1',
  'maestro_mozart_preconfig_v1',
  'maestro_appearance_mode_v1',
  'maestro_surface_mode_v1',
  'maestro_skip_landing_gate',
  'maestro_skip_intro',
  'maestro_terminal_user_styles_v1',
  'maestro_doc_studio_draft_v1',
];

function getBrowserLang(): 'fr' | 'en' | 'zh' {
  try {
    const saved = localStorage.getItem('maestro_lang');
    if (saved === 'en' || saved === 'zh' || saved === 'fr') return saved;
    const nav = (navigator.language || '').toLowerCase();
    if (nav.startsWith('en')) return 'en';
    if (nav.startsWith('zh')) return 'zh';
  } catch {
    // Ignore storage/navigator access errors
  }
  return 'fr';
}

const COPY = {
  fr: {
    badge: 'FILET DE SÉCURITÉ MAESTRO OS',
    title: 'Une erreur d’exécution a interrompu l’interface',
    desc: 'L’écran a été intercepté pour éviter une page blanche. Vous pouvez recharger l’application ou effectuer une réinitialisation d’urgence des états locaux corrompus.',
    errorLabel: 'Erreur détectée',
    stackLabel: 'Trace technique',
    reloadBtn: 'Recharger l’application',
    resetBtn: 'Réinitialisation d’urgence',
    resetHint: 'Efface uniquement les sauvegardes locales corrompues (autosave, thème, pré-configuration) et rouvre la page d’accueil et le briefing de Mozart.',
  },
  en: {
    badge: 'MAESTRO OS SAFETY NET',
    title: 'A runtime error interrupted the interface',
    desc: 'The crash was intercepted to prevent a blank screen. You can reload the app or perform an emergency reset to clear corrupted local state.',
    errorLabel: 'Detected error',
    stackLabel: 'Technical trace',
    reloadBtn: 'Reload application',
    resetBtn: 'Emergency reset',
    resetHint: 'Clears only corrupted local state (autosave, theme, pre-configuration) and reopens LandingGate and the Mozart briefing.',
  },
  zh: {
    badge: 'MAESTRO OS 安全保护',
    title: '运行时错误中断了界面加载',
    desc: '系统已拦截此次崩溃以避免白屏。您可以尝试重新加载应用，或执行紧急重置以清理损坏的本地状态。',
    errorLabel: '检测到的错误',
    stackLabel: '技术堆栈',
    reloadBtn: '重新加载应用',
    resetBtn: '紧急重置状态',
    resetHint: '仅清理可能损坏的本地缓存（自动保存、主题、预配置），并重新打开欢迎页与 Mozart 导览。',
  },
} as const;

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      errorStack: '',
      componentStack: '',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || String(error || 'Unknown runtime error'),
      errorStack: error?.stack || '',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[MAESTRO ErrorBoundary]', error, info);
    this.setState({
      hasError: true,
      errorMessage: error?.message || String(error || 'Unknown runtime error'),
      errorStack: error?.stack || '',
      componentStack: info?.componentStack || '',
    });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleEmergencyReset = () => {
    try {
      for (const key of EMERGENCY_CLEAR_KEYS) {
        localStorage.removeItem(key);
      }
      // Also remove any malformed maestro_sdk_store entries
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('maestro_autosave')) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    } catch {
      // Ignore storage cleanup errors
    }
    window.location.href = window.location.pathname || '/';
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = getBrowserLang();
    const copy = COPY[lang];

    return (
      <div
        role="alert"
        className="fixed inset-0 z-[9999] flex items-center justify-center p-6 overflow-auto"
        style={{
          backgroundColor: '#0A0C12',
          color: '#E2E8F0',
          fontFamily: '"DM Sans", system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          className="w-full max-w-2xl rounded-2xl border p-6 shadow-2xl space-y-4"
          style={{
            backgroundColor: '#111520',
            borderColor: 'rgba(224, 82, 82, 0.45)',
          }}
        >
          <div className="space-y-1.5">
            <div
              className="text-[10px] font-semibold uppercase tracking-[0.16em]"
              style={{
                color: '#EF6B6B',
                fontFamily: '"JetBrains Mono", monospace',
              }}
            >
              {copy.badge}
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F1F5F9]">
              {copy.title}
            </h1>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              {copy.desc}
            </p>
          </div>

          <div
            className="rounded-xl border p-3.5 space-y-2"
            style={{
              backgroundColor: '#07090F',
              borderColor: 'rgba(255, 255, 255, 0.10)',
            }}
          >
            <div
              className="text-[10px] uppercase tracking-wider text-[#94A3B8]"
              style={{ fontFamily: '"JetBrains Mono", monospace' }}
            >
              {copy.errorLabel}
            </div>
            <pre
              className="text-xs text-[#FCA5A5] whitespace-pre-wrap break-words m-0"
              style={{ fontFamily: '"JetBrains Mono", monospace' }}
            >
              {this.state.errorMessage}
            </pre>
            {(this.state.errorStack || this.state.componentStack) && (
              <details className="pt-2">
                <summary
                  className="text-[11px] text-[#94A3B8] cursor-pointer select-none"
                  style={{ fontFamily: '"JetBrains Mono", monospace' }}
                >
                  {copy.stackLabel}
                </summary>
                <pre
                  className="mt-2 max-h-48 overflow-auto text-[10px] leading-relaxed text-[#CBD5E1] whitespace-pre-wrap break-words m-0"
                  style={{ fontFamily: '"JetBrains Mono", monospace' }}
                >
                  {this.state.errorStack}
                  {this.state.componentStack
                    ? `\n\n--- Component Stack ---\n${this.state.componentStack}`
                    : ''}
                </pre>
              </details>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleEmergencyReset}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer border transition-opacity hover:opacity-90"
              style={{
                backgroundColor: '#E05252',
                borderColor: '#EF6B6B',
                color: '#F6F5F2',
              }}
            >
              {copy.resetBtn}
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer border transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'rgba(255,255,255,0.06)',
                borderColor: 'rgba(255,255,255,0.16)',
                color: '#F1F5F9',
              }}
            >
              {copy.reloadBtn}
            </button>
          </div>

          <p className="text-[11px] text-[#94A3B8] leading-snug">
            {copy.resetHint}
          </p>
        </div>
      </div>
    );
  }
}
