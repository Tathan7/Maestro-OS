import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { LangCode } from '../types/maestro';
import { useI18n } from '../i18n/translations';

interface LanguageDropdownProps {
  onSelectLanguage?: (code: LangCode) => void;
  align?: 'left' | 'right';
  className?: string;
}

const LANGUAGE_OPTIONS: Array<{
  code: LangCode;
  shortLabel: string;
  fullLabel: string;
}> = [
  { code: 'fr', shortLabel: 'FR', fullLabel: 'Français' },
  { code: 'en', shortLabel: 'EN', fullLabel: 'English' },
  { code: 'zh', shortLabel: '中文', fullLabel: '简体中文' },
];

export function LanguageDropdown({
  onSelectLanguage,
  align = 'right',
  className = '',
}: LanguageDropdownProps) {
  const { lang, setLang } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activeOption =
    LANGUAGE_OPTIONS.find((opt) => opt.code === lang) || LANGUAGE_OPTIONS[0];

  function handleSelect(code: LangCode) {
    setLang(code);
    onSelectLanguage?.(code);
    setIsOpen(false);
  }

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label="Language"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1 font-mono-tabular px-2.5 py-2 rounded-xl text-[11px] font-semibold border cursor-pointer whitespace-nowrap shadow-lg transition-all ${
          isOpen
            ? 'theme-pill-active'
            : 'maestro-surface-pill border-white/[0.08] text-[#E2E8F0] bg-[rgba(12,15,24,0.82)] backdrop-blur-xl hover:bg-white/[0.08] hover:border-white/20'
        }`}
      >
        <span>{activeOption.shortLabel}</span>
        <ChevronDown
          className={`w-3 h-3 text-[#94A3B8] transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Language"
          className={`maestro-surface-card absolute top-[calc(100%+6px)] ${
            align === 'left' ? 'left-0' : 'right-0'
          } min-w-[144px] rounded-xl bg-[rgba(12,15,24,0.94)] backdrop-blur-xl border border-white/[0.09] p-1 shadow-2xl z-[80] space-y-0.5`}
        >
          {LANGUAGE_OPTIONS.map((opt) => {
            const selected = opt.code === lang;
            return (
              <button
                key={opt.code}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => handleSelect(opt.code)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                  selected
                    ? 'bg-white/[0.10] text-[#F1F5F9] font-semibold'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.05]'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <span className="font-mono-tabular text-[11px] w-6 text-left">
                    {opt.shortLabel}
                  </span>
                  <span className="text-[11px]">{opt.fullLabel}</span>
                </span>
                {selected && <Check className="w-3 h-3 text-[#E2E8F0] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
