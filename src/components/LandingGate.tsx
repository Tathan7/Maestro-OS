import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, HelpCircle } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { InteractiveGalaxy } from './InteractiveGalaxy';
import { LanguageDropdown } from './LanguageDropdown';
import { MaestroLogo } from './MaestroLogo';
import { MaestroPartitionIcon, MaestroTutorialIcon } from './MaestroIcons';
import type { AppearanceMode, SurfaceMode } from '../utils/themes';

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
  appearanceMode?: AppearanceMode;
  surfaceMode?: SurfaceMode;
  onUnlock: () => void;
  onOpenBriefing?: () => void;
  onOpenTutorial: () => void;
}

export function LandingGate({
  isOpen,
  effectsEnabled,
  appearanceMode = 'night',
  surfaceMode = 'galaxy',
  onUnlock,
  onOpenBriefing,
  onOpenTutorial,
}: LandingGateProps) {
  const { t } = useI18n();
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
      className={`maestro-surface-dialog fixed inset-0 z-[60] flex flex-col items-center justify-center px-6 py-10 bg-gradient-to-b from-[#05070C] to-[#0A0D16] text-[#E2E8F0] overflow-hidden select-none transition-opacity duration-300 ease-out ${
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
          appearanceMode={appearanceMode}
          surfaceMode={surfaceMode}
        />
      </div>

      {/* Subtle deep cosmic radial vignette (strictly pointer-events-none) */}
      <div
        aria-hidden="true"
        className="maestro-briefing-vignette pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, transparent 24%, rgba(5,7,12,0.68) 100%)',
        }}
      />

      {/* Top-right compact permanent Language Dropdown */}
      <div className="absolute top-5 right-5 z-50 pointer-events-auto">
        <LanguageDropdown />
      </div>

      {/* Main Centered Editorial Hero & Interactive Controls */}
      <div className="relative z-50 pointer-events-auto max-w-xl w-full flex flex-col items-center text-center">
        {/* ORCHESTRA SUITE Badge */}
        <div className="maestro-surface-pill inline-flex items-center px-3 py-1 rounded-full bg-[#121621]/72 border border-white/[0.08] backdrop-blur-xl mb-7 pointer-events-none">
          <span className="font-mono-tabular text-[10px] font-semibold tracking-[0.24em] uppercase text-[#94A3B8]">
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
        <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#F1F5F9] mb-3 pointer-events-none">
          {t('landingGate.title')}
        </h1>
        <p className="text-sm sm:text-base text-[#94A3B8] max-w-md leading-relaxed mb-8 pointer-events-none">
          {t('landingGate.tagline')}
        </p>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={handleEnterWorkspace}
          onMouseEnter={() => setIsCtaHovered(true)}
          onMouseLeave={() => setIsCtaHovered(false)}
          className="maestro-primary-cta group relative z-50 pointer-events-auto inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0A0C12] font-semibold text-sm tracking-wide shadow-lg cursor-pointer transition-all duration-200 active:scale-[0.98]"
        >
          <span>{t('landingGate.ctaOpen')}</span>
          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
        </button>

        {/* Secondary Discrete Links */}
        <div className="relative z-50 pointer-events-auto mt-6 flex flex-wrap items-center justify-center gap-3">
          {onOpenBriefing && (
            <button
              type="button"
              onClick={onOpenBriefing}
              className="maestro-surface-pill inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#121621]/72 hover:bg-white/[0.08] border border-white/[0.12] text-xs text-[#E2E8F0] hover:text-[#F1F5F9] backdrop-blur-xl cursor-pointer transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#C7D2E6]" />
              <span>{t('landingGate.briefingBtn')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenTutorial}
            className="maestro-surface-pill inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#121621]/72 hover:bg-white/[0.08] border border-white/[0.08] text-xs text-[#94A3B8] hover:text-[#F1F5F9] backdrop-blur-xl cursor-pointer transition-colors"
          >
            <MaestroTutorialIcon size={14} className="text-[#94A3B8]" />
            <span>{t('landingGate.tutorialBtn')}</span>
          </button>

          <a
            href={PARTITION_STUDIO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="maestro-surface-pill inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#121621]/72 hover:bg-white/[0.08] border border-white/[0.08] text-xs text-[#94A3B8] hover:text-[#F1F5F9] backdrop-blur-xl transition-colors"
          >
            <MaestroPartitionIcon size={14} className="text-[#94A3B8]" />
            <span>{t('landingGate.partitionLink')}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-[#94A3B8]" />
          </a>
        </div>

        {/* Skip on Startup Preference */}
        <label className="maestro-checkbox-label relative z-50 pointer-events-auto mt-8 inline-flex items-center gap-2 text-xs text-[#94A3B8] hover:text-[#E2E8F0] cursor-pointer select-none transition-colors">
          <input
            type="checkbox"
            checked={skipOnStartup}
            onChange={(e) => handleToggleSkip(e.target.checked)}
            className="w-3.5 h-3.5 rounded accent-[#0F172A] cursor-pointer"
          />
          <span>{t('landingGate.skipStartup')}</span>
        </label>
      </div>
    </div>
  );
}
