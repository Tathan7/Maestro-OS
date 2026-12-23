import { BookOpen } from 'lucide-react';
import type { LangCode } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  getGlobalVocabCopy,
  useIsLightUi,
  useVocabularyMode,
  type ModuleVocabHint,
} from '../utils/vocabularyMode';

interface VocabularyToggleProps {
  variant?: 'compact' | 'bar' | 'menu';
  className?: string;
}

export function VocabularyToggle({
  variant = 'compact',
  className = '',
}: VocabularyToggleProps) {
  const { lang } = useI18n();
  const { vocabMode, isSimple, setVocabMode } = useVocabularyMode();
  const isLight = useIsLightUi();
  const copy = getGlobalVocabCopy(lang as LangCode);

  const trackClass = isLight
    ? 'border-slate-300 bg-slate-100'
    : 'border-white/12 bg-[#0A0C12]';

  const getBtnClass = (active: boolean) =>
    active
      ? isLight
        ? 'maestro-surface-pill-active shadow-sm'
        : 'bg-white text-[#0A0C12] shadow-sm'
      : isLight
        ? 'text-slate-700 hover:text-slate-900'
        : 'text-slate-300 hover:text-white';

  if (variant === 'menu') {
    return (
      <div
        className={`pt-2 border-t space-y-1.5 ${
          isLight ? 'border-slate-200' : 'border-white/[0.08]'
        } ${className}`}
      >
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span
            className={`inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-[0.12em] font-semibold ${
              isLight ? 'text-slate-600' : 'text-[#94A3B8]'
            }`}
          >
            <BookOpen className="w-3 h-3 shrink-0" />
            <span>{copy.label}</span>
          </span>
          <span
            className={`font-mono-tabular text-[10px] font-semibold ${
              isLight ? 'text-slate-800' : 'theme-accent-text'
            }`}
          >
            {isSimple ? copy.simpleBtn : copy.technicalBtn}
          </span>
        </div>

        <div
          role="group"
          aria-label={copy.label}
          className={`grid grid-cols-2 gap-1 p-0.5 rounded-lg border ${trackClass}`}
        >
          {(['simple', 'technical'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setVocabMode(mode)}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${getBtnClass(
                vocabMode === mode
              )}`}
            >
              {mode === 'simple' ? copy.simpleBtn : copy.technicalBtn}
            </button>
          ))}
        </div>

        <p
          className={`text-[10px] leading-snug px-0.5 ${
            isLight ? 'text-slate-600' : 'text-[#94A3B8]'
          }`}
        >
          {isSimple ? copy.simpleDesc : copy.technicalDesc}
        </p>
      </div>
    );
  }

  if (variant === 'bar') {
    return (
      <div
        className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
          isLight
            ? 'border-slate-200 bg-white/95 shadow-sm'
            : 'border-white/10 bg-[#10141F]/85'
        } ${className}`}
      >
        <div className="min-w-0 flex flex-wrap items-center gap-2">
          <BookOpen
            className={`w-3.5 h-3.5 shrink-0 ${
              isLight ? 'text-slate-600' : 'text-[#94A3B8]'
            }`}
          />
          <span
            className={`font-mono-tabular text-[10px] uppercase tracking-wider font-semibold ${
              isLight ? 'text-slate-600' : 'text-slate-400'
            }`}
          >
            {copy.label}
          </span>
          {isSimple && copy.simpleBarHint && (
            <span
              className={`text-xs ${
                isLight ? 'text-slate-700' : 'text-slate-300'
              }`}
            >
              {copy.simpleBarHint}
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label={copy.label}
          title={copy.switcherTooltip}
          className={`inline-flex rounded-lg border p-0.5 gap-0.5 shrink-0 ${trackClass}`}
        >
          {(['simple', 'technical'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setVocabMode(mode)}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${getBtnClass(
                vocabMode === mode
              )}`}
            >
              {mode === 'simple' ? copy.simpleBtn : copy.technicalBtn}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={copy.label}
      title={copy.switcherTooltip}
      className={`inline-flex items-center rounded-lg border p-0.5 gap-0.5 shrink-0 ${trackClass} ${className}`}
    >
      {(['simple', 'technical'] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          onClick={() => setVocabMode(mode)}
          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition cursor-pointer whitespace-nowrap ${getBtnClass(
            vocabMode === mode
          )}`}
        >
          {mode === 'simple' ? copy.simpleBtn : copy.technicalBtn}
        </button>
      ))}
    </div>
  );
}

interface SimpleVocabBannerProps {
  hint: ModuleVocabHint;
  className?: string;
}

export function SimpleVocabBanner({ hint, className = '' }: SimpleVocabBannerProps) {
  const { isSimple } = useVocabularyMode();
  const isLight = useIsLightUi();

  if (!isSimple || (!hint.summary && hint.glossary.length === 0)) {
    return null;
  }

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 space-y-2 ${
        isLight
          ? 'border-sky-200 bg-sky-50/90 text-slate-800'
          : 'border-sky-400/25 bg-sky-500/[0.08] text-slate-200'
      } ${className}`}
    >
      <div className="flex items-start gap-2">
        <BookOpen
          className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
            isLight ? 'text-sky-700' : 'text-sky-300'
          }`}
        />
        <div className="min-w-0 space-y-0.5">
          <div
            className={`text-[10px] font-mono-tabular uppercase tracking-wider font-semibold ${
              isLight ? 'text-sky-800' : 'text-sky-300'
            }`}
          >
            {hint.badge}
          </div>
          {hint.summary && (
            <p
              className={`text-xs leading-relaxed ${
                isLight ? 'text-slate-700' : 'text-slate-300'
              }`}
            >
              {hint.summary}
            </p>
          )}
        </div>
      </div>

      {hint.glossary.length > 0 && (
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1.5 border-t ${
            isLight ? 'border-sky-200/80' : 'border-sky-400/15'
          }`}
        >
          {hint.glossary.map((item) => (
            <div key={item.term} className="text-[11px] leading-snug">
              <span
                className={`font-semibold ${
                  isLight ? 'text-slate-900' : 'text-slate-100'
                }`}
              >
                {item.term} :
              </span>{' '}
              <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                {item.meaning}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
