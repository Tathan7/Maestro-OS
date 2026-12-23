import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import App from './App.tsx';
import { LanguageProvider } from './i18n/translations';
import './index.css';

declare global {
  interface Window {
    __MAESTRO_SHOW_CRASH__?: (title: string, detail?: string) => void;
    __MAESTRO_BOOT_OK__?: boolean;
  }
}

function reportFatalBootError(err: unknown) {
  const message =
    err instanceof Error ? err.message : String(err || 'Unknown boot error');
  const stack = err instanceof Error && err.stack ? `\n\n${err.stack}` : '';
  console.error('[MAESTRO Boot Error]', err);
  if (typeof window.__MAESTRO_SHOW_CRASH__ === 'function') {
    window.__MAESTRO_SHOW_CRASH__('Erreur fatale au montage React', message + stack);
  }
}

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Root element #root not found in document.');
  }
  createRoot(rootEl).render(
    <ErrorBoundary>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </ErrorBoundary>
  );
  window.__MAESTRO_BOOT_OK__ = true;
} catch (err) {
  reportFatalBootError(err);
}
