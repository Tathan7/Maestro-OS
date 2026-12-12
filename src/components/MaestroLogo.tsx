import { useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import { useI18n } from '../i18n/translations';

interface MaestroLogoProps {
  variant?: 'compact' | 'hero' | 'splash';
  effectsEnabled?: boolean;
  hoverBoost?: boolean;
  onLogoClick?: () => void;
  clickTitle?: string;
  className?: string;
}

const CUSTOM_LOGO_STORAGE_KEY = 'maestro_custom_logo_dataurl';
const PRIMARY_MAESTRO_ASSET = '/assets/maestro-emblem.png';
const SECONDARY_MAESTRO_ASSET = '/assets/aistudio/image_73d538cd.png';
const TERTIARY_MAESTRO_ASSET = '/assets/aistudio/image_2d8d0f57.png';

const HERO_STARS: Array<{
  top: string;
  left: string;
  size: number;
  dur: string;
  delay: string;
}> = [
  { top: '16%', left: '7%', size: 1.5, dur: '3.2s', delay: '0s' },
  { top: '78%', left: '12%', size: 1, dur: '4.1s', delay: '0.9s' },
  { top: '22%', left: '34%', size: 1.5, dur: '3.6s', delay: '1.6s' },
  { top: '14%', left: '62%', size: 1, dur: '4.5s', delay: '0.4s' },
  { top: '82%', left: '76%', size: 1.5, dur: '3.8s', delay: '2.1s' },
  { top: '24%', left: '93%', size: 2, dur: '4.2s', delay: '1.1s' },
];

const COMPACT_STARS: Array<{
  top: string;
  left: string;
  size: number;
  dur: string;
  delay: string;
}> = [
  { top: '18%', left: '8%', size: 1, dur: '3.6s', delay: '0s' },
  { top: '76%', left: '22%', size: 1.2, dur: '4.4s', delay: '1.2s' },
  { top: '20%', left: '88%', size: 1, dur: '3.9s', delay: '0.6s' },
];

type FallbackStage = 'custom' | 'primary' | 'secondary' | 'tertiary' | 'svg';

/**
 * Logo officiel MAESTRO OS :
 * - Emblème purifié & centré (/assets/maestro-emblem.png) sans aucun artefact textuel ("M"),
 *   isolé dans un cercle aux bords fondus (masque radial + mix-blend-mode: lighten).
 * - Fallbacks en cascade puis emblème géométrique minimaliste anneau + baguette.
 * - Effet Galaxie & éclat à la pointe de la baguette contrôlés par `effectsEnabled`.
 * - Cliquable via `onLogoClick` pour revenir vers l'écran de garde sans effacer le projet.
 */
export function MaestroLogo({
  variant = 'compact',
  effectsEnabled = true,
  hoverBoost = false,
  onLogoClick,
  clickTitle,
  className = '',
}: MaestroLogoProps) {
  const { t } = useI18n();
  const isHero = variant === 'hero';
  const isSplash = variant === 'splash';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [customSrc, setCustomSrc] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_LOGO_STORAGE_KEY);
      return saved || null;
    } catch {
      return null;
    }
  });

  const [stage, setStage] = useState<FallbackStage>(() =>
    customSrc ? 'custom' : 'primary'
  );

  const activeImgSrc =
    stage === 'custom' && customSrc
      ? customSrc
      : stage === 'primary'
        ? PRIMARY_MAESTRO_ASSET
        : stage === 'secondary'
          ? SECONDARY_MAESTRO_ASSET
          : stage === 'tertiary'
            ? TERTIARY_MAESTRO_ASSET
            : null;

  function handleImageError() {
    setStage((prev) => {
      if (prev === 'custom') return 'primary';
      if (prev === 'primary') return 'secondary';
      if (prev === 'secondary') return 'tertiary';
      return 'svg';
    });
  }

  function handleCustomLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        try {
          localStorage.setItem(CUSTOM_LOGO_STORAGE_KEY, reader.result);
        } catch {
          // Ignore quota error
        }
        setCustomSrc(reader.result);
        setStage('custom');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  const stars = isHero || isSplash ? HERO_STARS : COMPACT_STARS;
  const interactive = Boolean(onLogoClick);

  const containerSizeClass = isSplash
    ? 'flex-col justify-center gap-4 sm:gap-5 px-4 sm:px-8 py-4 sm:py-6 rounded-full bg-transparent max-w-full'
    : isHero
      ? 'h-[76px] gap-4 sm:gap-6 px-6 rounded-2xl border border-white/10 bg-[#000000]'
      : 'h-[34px] gap-2.5 px-2.5 rounded-lg bg-[#000000]';

  const emblemBoxClass = isSplash
    ? 'w-[172px] h-[172px] sm:w-[216px] sm:h-[216px]'
    : isHero
      ? 'w-[62px] h-[62px]'
      : 'w-[30px] h-[30px]';

  const circleMaskStyle: CSSProperties = {
    WebkitMaskImage:
      'radial-gradient(circle at 50% 50%, #000000 54%, rgba(0,0,0,0.72) 73%, transparent 96%)',
    maskImage:
      'radial-gradient(circle at 50% 50%, #000000 54%, rgba(0,0,0,0.72) 73%, transparent 96%)',
  };

  const imgObjectStyle: CSSProperties =
    stage === 'secondary'
      ? {
          mixBlendMode: 'lighten',
          objectFit: 'cover',
          objectPosition: '18% center',
          transform: 'scale(1.18)',
        }
      : {
          mixBlendMode: 'lighten',
          objectFit: 'contain',
          objectPosition: 'center center',
        };

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      title={clickTitle}
      aria-label={clickTitle || 'MAESTRO OS'}
      onClick={onLogoClick}
      onKeyDown={
        interactive
          ? (ev) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                onLogoClick?.();
              }
            }
          : undefined
      }
      className={`relative overflow-visible inline-flex items-center select-none ${containerSizeClass} ${
        interactive ? 'cursor-pointer transition-transform duration-300' : ''
      } ${className}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCustomLogoUpload}
      />

      {/* Micro-étoiles minimalistes (désactivées en mode Simple & Épuré) */}
      {effectsEnabled &&
        !isSplash &&
        stars.map((star, idx) => {
          const starStyle: CSSProperties = {
            top: star.top,
            left: star.left,
            width: `${star.size}px`,
            height: `${star.size}px`,
            ['--twinkle-dur' as string]: star.dur,
            ['--twinkle-delay' as string]: star.delay,
          };
          return (
            <span
              key={idx}
              aria-hidden="true"
              style={starStyle}
              className="maestro-logo-star absolute rounded-full pointer-events-none z-0"
            />
          );
        })}

      {/* Balayage lumineux diagonal discret */}
      {effectsEnabled && !isSplash && (
        <span
          aria-hidden="true"
          className="maestro-logo-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 z-20 mix-blend-screen"
        />
      )}

      {/* Emblème circulaire isolé aux bords fondus + halo argenté + liseré orbital */}
      <div
        className={`relative z-10 flex items-center justify-center shrink-0 ${emblemBoxClass}`}
      >
        {effectsEnabled && (
          <>
            <span
              aria-hidden="true"
              style={
                isSplash
                  ? {
                      background:
                        'radial-gradient(circle at center, rgba(255,255,255,0.28) 0%, rgba(228,228,231,0.12) 48%, transparent 74%)',
                      opacity: hoverBoost ? 1 : 0.72,
                      transform: hoverBoost ? 'scale(1.16)' : 'scale(1)',
                      transition: 'opacity 320ms ease, transform 320ms ease',
                    }
                  : undefined
              }
              className={`pointer-events-none absolute rounded-full ${
                isSplash
                  ? 'w-[240px] h-[240px] sm:w-[280px] sm:h-[280px]'
                  : isHero
                    ? 'maestro-logo-rim w-[64px] h-[64px]'
                    : 'maestro-logo-rim w-[32px] h-[32px]'
              }`}
            />
            {/* Liseré circulaire lumineux argenté entourant le Maestro */}
            <span
              aria-hidden="true"
              style={{
                borderColor: isSplash
                  ? hoverBoost
                    ? 'rgba(244,244,245,0.42)'
                    : 'rgba(228,228,231,0.22)'
                  : undefined,
                boxShadow: isSplash && hoverBoost
                  ? '0 0 24px rgba(255,255,255,0.25), inset 0 0 18px rgba(255,255,255,0.08)'
                  : undefined,
                transition: 'border-color 300ms ease, box-shadow 300ms ease',
              }}
              className={`pointer-events-none absolute rounded-full border ${
                isSplash
                  ? 'w-[172px] h-[172px] sm:w-[214px] sm:h-[214px]'
                  : isHero
                    ? 'w-[58px] h-[58px] border-white/15'
                    : 'w-[28px] h-[28px] border-white/15'
              }`}
            />
            {!isSplash && (
              <span
                aria-hidden="true"
                style={{ transform: 'rotate(-16deg)' }}
                className={`maestro-logo-orbit pointer-events-none absolute rounded-full ${
                  isHero ? 'w-[68px] h-[24px]' : 'w-[34px] h-[13px]'
                }`}
              />
            )}
          </>
        )}

        {/* Éclat stellaire à l'extrémité exacte de la baguette pointant vers les étoiles */}
        {isSplash && effectsEnabled && (
          <span
            aria-hidden="true"
            style={{
              boxShadow: hoverBoost
                ? '0 0 20px 5px rgba(255,255,255,0.98), 0 0 42px 10px rgba(228,228,231,0.62)'
                : '0 0 9px 2px rgba(255,255,255,0.72)',
              transform: hoverBoost ? 'scale(1.55)' : 'scale(1)',
            }}
            className="pointer-events-none absolute top-[41.5%] right-[12%] z-20 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-white transition-all duration-300"
          />
        )}

        {activeImgSrc === null ? (
          /* Fallback géométrique minimaliste (anneau orbital argenté + baguette lumineuse diagonale) */
          <span
            role="button"
            tabIndex={0}
            title={t('logo.uploadFallback')}
            onClick={(ev) => {
              ev.stopPropagation();
              if (onLogoClick) {
                onLogoClick();
              } else {
                fileInputRef.current?.click();
              }
            }}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.stopPropagation();
                if (onLogoClick) {
                  onLogoClick();
                } else {
                  fileInputRef.current?.click();
                }
              }
            }}
            className={`relative z-10 inline-flex items-center justify-center shrink-0 cursor-pointer rounded-full hover:bg-white/[0.06] transition-colors ${
              isSplash
                ? 'w-[128px] h-[128px]'
                : isHero
                  ? 'w-[54px] h-[54px]'
                  : 'w-[28px] h-[28px]'
            }`}
          >
            <svg
              viewBox="0 0 28 28"
              aria-hidden="true"
              className={
                isSplash
                  ? 'w-[86px] h-[86px] overflow-visible'
                  : 'w-[28px] h-[28px] overflow-visible'
              }
            >
              <circle
                cx="14"
                cy="14"
                r="9.5"
                fill="none"
                stroke="#E4E4E7"
                strokeOpacity="0.65"
                strokeWidth="1.1"
              />
              <line
                x1="5.5"
                y1="22.5"
                x2="23.5"
                y2="4.5"
                stroke="#FFFFFF"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <circle cx="23.5" cy="4.5" r="2.2" fill="#FFFFFF" />
            </svg>
          </span>
        ) : (
          /* Cercle transparent aux bords fondus sans cadre carré brut */
          <div
            style={circleMaskStyle}
            className={`relative z-10 overflow-hidden rounded-full shrink-0 ${
              isSplash
                ? 'w-[172px] h-[172px] sm:w-[214px] sm:h-[214px]'
                : isHero
                  ? 'w-[58px] h-[58px]'
                  : 'w-[28px] h-[28px]'
            }`}
          >
            <img
              src={activeImgSrc}
              alt="MAESTRO OS"
              onError={handleImageError}
              style={imgObjectStyle}
              className="w-full h-full block pointer-events-none"
            />
          </div>
        )}
      </div>

      {/* Typographie CSS haute précision en majuscules espacées blanc pur */}
      <span
        style={{
          fontFamily: "'Plus Jakarta Sans', 'DM Sans', sans-serif",
          fontWeight: 300,
          letterSpacing: isSplash ? '0.46em' : '0.35em',
          wordSpacing: isSplash ? '0.55em' : undefined,
        }}
        className={`relative z-10 uppercase text-[#FFFFFF] whitespace-nowrap leading-none ${
          isSplash
            ? 'text-lg sm:text-2xl md:text-3xl text-center pl-[0.46em]'
            : isHero
              ? 'text-xl sm:text-3xl pl-[0.15em]'
              : 'text-[11px] sm:text-xs pl-[0.1em]'
        }`}
      >
        MAESTRO OS
      </span>
    </div>
  );
}
