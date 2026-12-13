import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { LangCode } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { InteractiveGalaxy } from './InteractiveGalaxy';
import { MaestroLogo } from './MaestroLogo';
import { MaestroPartitionIcon, MaestroTutorialIcon } from './MaestroIcons';

export const LANDING_GATE_SKIP_STORAGE_KEY = 'maestro_skip_landing_gate_v1';
export const PARTITION_STUDIO_URL =
  'https://orchestra-partition-production.up.railway.app';

export function readSkipLandingGatePreference(): boolean {
  try {
    return localStorage.getItem(LANDING_GATE_SKIP_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSkipLandingGatePreference(skip: boolean): void {
  try {
    if (skip) {
      localStorage.setItem(LANDING_GATE_SKIP_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(LANDING_GATE_SKIP_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

interface LandingGateProps {
  isOpen: boolean;
  effectsEnabled: boolean;
  onUnlock: () => void;
  onOpenTutorial: () => void;
}

export function LandingGate({
  isOpen,
  effectsEnabled,
  onUnlock,
  onOpenTutorial,
}: LandingGateProps) {
  const { lang, setLang, t } = useI18n();
  const [isRendered, setIsRendered] = useState(isOpen);
  const [isExiting, setIsExiting] = useState(false);
  const [isCtaHovered, setIsCtaHovered] = useState(false);
  const [skipOnStartup, setSkipOnStartup] = useState<boolean>(() =>
    readSkipLandingGatePreference()
  );
  const exitTimerRef = useRef<number | null>(null);
  const isExitingRef = useRef(false);

  useEffect(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    isExitingRef.current = false;

    if (isOpen) {
      setIsExiting(false);
      setIsRendered(true);
      setSkipOnStartup(readSkipLandingGatePreference());
    } else {
      setIsExiting(false);
      setIsRendered(false);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, []);

  if (!isRendered) return null;

  function handleEnterWorkspace() {
    if (isExitingRef.current) return;
    isExitingRef.current = true;
    setIsCtaHovered(false);

    if (!effectsEnabled) {
      setIsRendered(false);
      setIsExiting(false);
      isExitingRef.current = false;
      onUnlock();
      return;
    }

    setIsExiting(true);
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      isExitingRef.current = false;
      setIsRendered(false);
      setIsExiting(false);
      onUnlock();
    }, 260);
  }

  function handleToggleSkip(checked: boolean) {
    setSkipOnStartup(checked);
    writeSkipLandingGatePreference(checked);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Maestro OS — Orchestra Suite"
      className={`fixed inset-0 z-[60] flex flex-col items-center justify-center px-6 py-10 bg-gradient-to-b from-[#020307] to-[#05070E] text-[#F5F7FF] overflow-hidden select-none transition-opacity duration-300 ease-out ${
        isExiting
          ? 'opacity-0 pointer-events-none'
          : 'opacity-100 pointer-events-auto'
      }`}
    >
      {/* 60fps High-DPI Interactive Galaxy Backdrop (strictly pointer-events-none) */}
      <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
        <InteractiveGalaxy
          effectsEnabled={effectsEnabled}
          hoverBoost={isCtaHovered}
        />
      </div>

      {/* Subtle deep cosmic radial vignette (strictly pointer-events-none) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, transparent 28%, rgba(2,3,7,0.58) 100%)',
        }}
      />

      {/* Top-right discrete Language Switcher */}
      <div
        role="group"
        aria-label="Language"
        className="absolute top-5 right-5 z-50 pointer-events-auto inline-flex items-center rounded-xl bg-[#05070E]/85 border border-white/10 p-0.5 backdrop-blur-md"
      >
        {(['fr', 'en', 'zh'] as LangCode[]).map((code) => (
          <button
            key={code}
            type="button"
            onClick={() => setLang(code)}
            className={`font-mono-tabular px-2.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors ${
              lang === code
                ? 'bg-[#F5F7FF] text-[#020307]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            {code === 'zh' ? '中文' : code.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Main Centered Editorial Hero & Interactive Controls */}
      <div className="relative z-50 pointer-events-auto max-w-xl w-full flex flex-col items-center text-center">
        {/* ORCHESTRA SUITE Badge */}
        <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 backdrop-blur-md mb-7 pointer-events-none">
          <span className="font-mono-tabular text-[10px] font-semibold tracking-[0.24em] uppercase text-[#C7D2E6]">
            {t('landingGate.suiteBadge')}
          </span>
        </div>

        {/* Large Eclipse MaestroLogo */}
        <div className="mb-5 pointer-events-none">
          <MaestroLogo
            size="lg"
            effectsEnabled={effectsEnabled}
            hoverBoost={isCtaHovered}
          />
        </div>

        {/* Title & Tagline */}
        <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#F5F7FF] mb-3 pointer-events-none">
          {t('landingGate.title')}
        </h1>
        <p className="text-sm sm:text-base text-[#C7D2E6]/75 max-w-md leading-relaxed mb-8 pointer-events-none">
          {t('landingGate.tagline')}
        </p>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={handleEnterWorkspace}
          onMouseEnter={() => setIsCtaHovered(true)}
          onMouseLeave={() => setIsCtaHovered(false)}
          className="group relative z-50 pointer-events-auto inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#F5F7FF] hover:bg-white text-[#020307] font-semibold text-sm tracking-wide shadow-[0_10px_34px_rgba(199,210,230,0.24)] hover:shadow-[0_14px_42px_rgba(245,247,255,0.42)] cursor-pointer transition-all duration-200 active:scale-[0.98]"
        >
          <span>{t('landingGate.ctaOpen')}</span>
          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
        </button>

        {/* Secondary Discrete Links */}
        <div className="relative z-50 pointer-events-auto mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenTutorial}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs text-[#C7D2E6] hover:text-[#F5F7FF] cursor-pointer transition-colors"
          >
            <MaestroTutorialIcon size={14} className="text-[#C7D2E6]" />
            <span>{t('landingGate.tutorialBtn')}</span>
          </button>

          <a
            href={PARTITION_STUDIO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs text-[#C7D2E6] hover:text-[#F5F7FF] transition-colors"
          >
            <MaestroPartitionIcon size={14} className="text-[#C7D2E6]" />
            <span>{t('landingGate.partitionLink')}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#C7D2E6]" />
          </a>
        </div>

        {/* Skip on Startup Preference */}
        <label className="relative z-50 pointer-events-auto mt-8 inline-flex items-center gap-2 text-xs text-zinc-400 hover:text-[#F5F7FF] cursor-pointer select-none transition-colors">
          <input
            type="checkbox"
            checked={skipOnStartup}
            onChange={(e) => handleToggleSkip(e.target.checked)}
            className="w-3.5 h-3.5 rounded accent-[#C7D2E6] cursor-pointer"
          />
          <span>{t('landingGate.skipStartup')}</span>
        </label>
      </div>
    </div>
  );
}
