import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  KeyRound,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { LangCode } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { InteractiveGalaxy } from './InteractiveGalaxy';
import { PARTITION_STUDIO_URL } from './LandingGate';
import { MaestroPartitionIcon } from './MaestroIcons';
import { MaestroLogo } from './MaestroLogo';
import { MozartAvatar } from './MozartAvatar';

export const MAESTRO_SKIP_INTRO_KEY = 'maestro_skip_intro';

export function readSkipIntroPreference(): boolean {
  try {
    return localStorage.getItem(MAESTRO_SKIP_INTRO_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeSkipIntroPreference(skip: boolean): void {
  try {
    if (skip) {
      localStorage.setItem(MAESTRO_SKIP_INTRO_KEY, 'true');
    } else {
      localStorage.removeItem(MAESTRO_SKIP_INTRO_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

type FaqId = 'q1' | 'q2' | 'q3' | 'q4' | 'q5';

interface MozartBriefingViewProps {
  isOpen: boolean;
  effectsEnabled: boolean;
  onContinueToConfigs: () => void;
  onOpenAiConnectors: () => void;
}

export function MozartBriefingView({
  isOpen,
  effectsEnabled,
  onContinueToConfigs,
  onOpenAiConnectors,
}: MozartBriefingViewProps) {
  const { lang, setLang, t } = useI18n();
  const [selectedFaq, setSelectedFaq] = useState<FaqId>('q1');
  const [ringPulse, setRingPulse] = useState(false);
  const [skipIntro, setSkipIntro] = useState<boolean>(() =>
    readSkipIntroPreference()
  );
  const [apiLaterNote, setApiLaterNote] = useState(false);
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSkipIntro(readSkipIntroPreference());
      setApiLaterNote(false);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const faqs: Array<{
    id: FaqId;
    question: string;
    answer: string;
    icon: typeof Sparkles | typeof MaestroPartitionIcon;
  }> = [
    {
      id: 'q1',
      question: t('mozartIntro.q1'),
      answer: t('mozartIntro.a1'),
      icon: Layers,
    },
    {
      id: 'q2',
      question: t('mozartIntro.q2'),
      answer: t('mozartIntro.a2'),
      icon: ChevronRight,
    },
    {
      id: 'q3',
      question: t('mozartIntro.q3'),
      answer: t('mozartIntro.a3'),
      icon: MaestroPartitionIcon,
    },
    {
      id: 'q4',
      question: t('mozartIntro.q4'),
      answer: t('mozartIntro.a4'),
      icon: ShieldCheck,
    },
    {
      id: 'q5',
      question: t('mozartIntro.q5'),
      answer: t('mozartIntro.a5'),
      icon: KeyRound,
    },
  ];

  const activeFaq = faqs.find((f) => f.id === selectedFaq) || faqs[0];

  function handleSelectFaq(id: FaqId) {
    setSelectedFaq(id);
    setApiLaterNote(false);
    setRingPulse(true);
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setRingPulse(false);
      pulseTimerRef.current = null;
    }, 480);
  }

  function handleToggleSkipIntro(checked: boolean) {
    setSkipIntro(checked);
    writeSkipIntroPreference(checked);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('mozartIntro.title')}
      className="fixed inset-0 z-[55] flex flex-col items-center justify-center px-4 py-8 sm:px-6 bg-gradient-to-b from-[#0A0C12] to-[#0F131C] text-[#E2E8F0] overflow-y-auto select-none"
    >
      {/* Interactive Galaxy Backdrop (strictly pointer-events-none) */}
      <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
        <InteractiveGalaxy
          effectsEnabled={effectsEnabled}
          hoverBoost={ringPulse}
        />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 38%, transparent 25%, rgba(10,12,18,0.62) 100%)',
        }}
      />

      {/* Top Bar: Compact Brand + Language Switcher + Instant Skip */}
      <div className="fixed top-4 left-4 right-4 z-50 flex items-center justify-between gap-3 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[#121621]/72 border border-white/[0.08] backdrop-blur-xl">
          <MaestroLogo size="sm" variant="compact" effectsEnabled={effectsEnabled} />
          <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#94A3B8] hidden sm:inline">
            {t('mozartIntro.badge')}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <div
            role="group"
            aria-label="Language"
            className="inline-flex items-center rounded-xl bg-[#121621]/72 border border-white/[0.08] p-0.5 backdrop-blur-xl"
          >
            {(['fr', 'en', 'zh'] as LangCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`font-mono-tabular px-2.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors ${
                  lang === code
                    ? 'bg-[#E2E8F0] text-[#0A0C12]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {code === 'zh' ? '中文' : code.toUpperCase()}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onContinueToConfigs}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#121621]/72 hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9] backdrop-blur-xl cursor-pointer transition-colors"
          >
            <span>{t('mozartIntro.skipBtn')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Centered Mozart Briefing Card */}
      <div className="relative z-40 pointer-events-auto w-full max-w-3xl my-auto pt-14 pb-4 space-y-6">
        {/* Mozart Sculptural Header */}
        <div className="flex flex-col items-center text-center space-y-4">
          <div
            className={`relative inline-flex items-center justify-center p-3 rounded-full border transition-all duration-300 ${
              ringPulse
                ? 'border-white/40 bg-white/[0.06] scale-105 shadow-[0_0_32px_rgba(226,232,240,0.18)]'
                : 'border-white/[0.08] bg-[#121621]/72'
            }`}
          >
            <MozartAvatar size="lg" isThinking={ringPulse} className="!w-14 !h-14" />
          </div>

          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5F9]">
              {t('mozartIntro.title')}
            </h1>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              {t('mozartIntro.greeting')}
            </p>
          </div>
        </div>

        {/* 1-Click Pre-Chosen Questions */}
        <div className="space-y-2.5">
          <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#94A3B8] text-center">
            {t('mozartIntro.faqHeading')}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {faqs.map((faq) => {
              const Icon = faq.icon;
              const isSelected = selectedFaq === faq.id;
              return (
                <button
                  key={faq.id}
                  type="button"
                  onClick={() => handleSelectFaq(faq.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs text-left transition-all cursor-pointer backdrop-blur-xl ${
                    isSelected
                      ? 'border-white/35 bg-white/[0.09] text-[#F1F5F9] font-medium shadow-lg'
                      : 'border-white/[0.08] bg-[#121621]/72 text-[#E2E8F0] hover:border-white/25 hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-[#C7D2E6] shrink-0" />
                  <span>{faq.question}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Answer Panel */}
        <div
          key={activeFaq.id}
          className="rounded-2xl border border-white/[0.08] bg-[#121621]/78 backdrop-blur-xl p-5 sm:p-6 space-y-4 shadow-2xl transition-all duration-200 select-text"
        >
          <div className="flex items-start gap-3">
            <MozartAvatar size="sm" isThinking={ringPulse} className="mt-0.5" />
            <div className="space-y-2 min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#F1F5F9]">
                {activeFaq.question}
              </div>
              <p className="text-sm text-[#E2E8F0] leading-relaxed">
                {activeFaq.answer}
              </p>
            </div>
          </div>

          {/* Contextual 1-Click Mini Action */}
          <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
            {(activeFaq.id === 'q1' || activeFaq.id === 'q2') && (
              <button
                type="button"
                onClick={onContinueToConfigs}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.1] text-[#E2E8F0] cursor-pointer transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-[#C7D2E6]" />
                <span>{t('mozartIntro.actionConfigs')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

            {activeFaq.id === 'q3' && (
              <a
                href={PARTITION_STUDIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.1] text-[#E2E8F0] transition-colors"
              >
                <MaestroPartitionIcon size={14} className="text-[#C7D2E6]" />
                <span>{t('mozartIntro.actionPartition')}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            )}

            {(activeFaq.id === 'q4' || activeFaq.id === 'q5') && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setApiLaterNote(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.1] text-[#E2E8F0] cursor-pointer transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#C7D2E6]" />
                  <span>{t('mozartIntro.actionApiLater')}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAiConnectors}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.08] bg-transparent hover:bg-white/[0.06] text-[#94A3B8] hover:text-[#F1F5F9] cursor-pointer transition-colors"
                >
                  <span>{t('connectors.portalBtn')}</span>
                </button>
                {apiLaterNote && (
                  <span className="text-[11px] text-[#94A3B8]">
                    {t('mozartIntro.actionApiNote')}
                  </span>
                )}
              </div>
            )}

            <span className="font-mono-tabular text-[10px] text-[#64748B] ml-auto">
              Mozart · MAESTRO OS
            </span>
          </div>
        </div>

        {/* Footer Controls: Don't Show Again + Primary CTA */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer select-none transition-colors">
            <input
              type="checkbox"
              checked={skipIntro}
              onChange={(e) => handleToggleSkipIntro(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-[#C7D2E6] cursor-pointer"
            />
            <span>{t('mozartIntro.dontShowAgain')}</span>
          </label>

          <button
            type="button"
            onClick={onContinueToConfigs}
            className="group inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0A0C12] font-semibold text-sm tracking-wide shadow-lg cursor-pointer transition-all duration-200 active:scale-[0.98]"
          >
            <span>{t('mozartIntro.continueBtn')}</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
          </button>
        </div>
      </div>
    </div>
  );
}
