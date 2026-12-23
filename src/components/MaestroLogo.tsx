import { useId } from 'react';

export interface MaestroLogoProps {
  size?: 'sm' | 'lg';
  variant?: 'compact' | 'hero' | 'splash';
  effectsEnabled?: boolean;
  hoverBoost?: boolean;
  showWordmark?: boolean;
  onLogoClick?: () => void;
  clickTitle?: string;
  className?: string;
}

export function MaestroLogo({
  size,
  variant = 'compact',
  effectsEnabled = true,
  hoverBoost = false,
  showWordmark,
  onLogoClick,
  clickTitle,
  className = '',
}: MaestroLogoProps) {
  const uid = useId().replace(/:/g, '');
  const resolvedSize: 'sm' | 'lg' =
    size ?? (variant === 'splash' ? 'lg' : 'sm');
  const isLarge = resolvedSize === 'lg';
  const isHeroCard = variant === 'hero' && !isLarge;
  const shouldShowWordmark =
    showWordmark ?? (variant === 'compact' || variant === 'hero');

  const svgDim = isLarge ? 104 : isHeroCard ? 36 : 28;
  const strokeWidth = isLarge ? 1.2 : 1.4;

  // Point on the unrotated Saturn ring (cx=32, cy=32, rx=25.5, ry=8.2) at theta=-0.32 rad
  // When placed inside rotate(-24 32 32), this lands cleanly on the upper-right rim (~53.1, 19.8)
  const flareX = 56.2;
  const flareY = 29.42;

  const emblemSvg = (
    <div
      className={`relative shrink-0 inline-flex items-center justify-center ${
        isLarge ? 'w-[104px] h-[104px]' : isHeroCard ? 'w-9 h-9' : 'w-7 h-7'
      }`}
    >
      {/* Subtle stellar silver-platinum aura behind large eclipse */}
      {isLarge && effectsEnabled && (
        <span
          aria-hidden="true"
          style={{
            background:
              'radial-gradient(circle, rgba(255,255,255,0.20) 0%, rgba(199,210,230,0.10) 42%, transparent 72%)',
          }}
          className={`pointer-events-none absolute -inset-7 rounded-full blur-xl transition-transform duration-500 ${
            hoverBoost ? 'scale-115 opacity-95' : 'maestro-logo-rim opacity-80'
          }`}
        />
      )}

      <svg
        viewBox="0 0 64 64"
        width={svgDim}
        height={svgDim}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="maestro-logo-svg relative z-10 overflow-visible"
      >
        <defs>
          <radialGradient id={`eclipseCore_${uid}`} cx="42%" cy="38%" r="65%">
            <stop offset="0%" stopColor="#0A0E1B" />
            <stop offset="68%" stopColor="#03050B" />
            <stop offset="100%" stopColor="#020307" />
          </radialGradient>
          <radialGradient id={`eclipseCorona_${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.32" />
            <stop offset="72%" stopColor="#C7D2E6" stopOpacity="0.10" />
            <stop offset="100%" stopColor="#020307" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`starFlareHalo_${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#C7D2E6" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#C7D2E6" stopOpacity="0" />
          </radialGradient>
          <linearGradient
            id={`ringFrontGrad_${uid}`}
            x1="6"
            y1="32"
            x2="58"
            y2="32"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#C7D2E6" stopOpacity="0.55" />
            <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.92" />
          </linearGradient>
          <filter
            id={`eclipseGlow_${uid}`}
            x="-60%"
            y="-60%"
            width="220%"
            height="220%"
          >
            <feGaussianBlur stdDeviation="1.45" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Soft outer corona around central eclipse core */}
        <circle
          cx="32"
          cy="32"
          r={isLarge ? 20 : 18}
          fill={`url(#eclipseCorona_${uid})`}
        />

        {/* Back arc of inclined Saturn orbital ring (occluded by central eclipse core) */}
        <g transform="rotate(-24 32 32)">
          <g
            className={isLarge && effectsEnabled ? 'maestro-eclipse-ring' : undefined}
            style={{ transformOrigin: '32px 32px' }}
          >
            <path
              d="M 6.5 32 A 25.5 8.2 0 0 1 57.5 32"
              stroke="rgba(255, 255, 255, 0.36)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* Central Eclipse Core / Galactic Black Hole */}
        <circle
          cx="32"
          cy="32"
          r="11.2"
          fill={`url(#eclipseCore_${uid})`}
          stroke="rgba(255, 255, 255, 0.90)"
          strokeWidth={strokeWidth}
          filter={effectsEnabled ? `url(#eclipseGlow_${uid})` : undefined}
        />

        {/* Subtle inner platinum crescent reflection on upper-right rim */}
        <path
          d="M 27.2 22.1 A 11.2 11.2 0 0 1 42.1 27.4"
          stroke="#FFFFFF"
          strokeOpacity="0.88"
          strokeWidth={isLarge ? 1.5 : 1.7}
          strokeLinecap="round"
        />

        {/* Front arc of inclined Saturn orbital ring + 4-branch star flare on upper-right edge */}
        <g transform="rotate(-24 32 32)">
          <g
            className={isLarge && effectsEnabled ? 'maestro-eclipse-ring' : undefined}
            style={{ transformOrigin: '32px 32px' }}
          >
            <path
              d="M 57.5 32 A 25.5 8.2 0 0 1 6.5 32"
              stroke={`url(#ringFrontGrad_${uid})`}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              filter={effectsEnabled ? `url(#eclipseGlow_${uid})` : undefined}
            />

            {/* Bright 4-branch star flare anchored on the upper-right edge of the orbital ring */}
            <g transform={`translate(${flareX} ${flareY}) rotate(24)`}>
              <g
                className={
                  effectsEnabled ? 'maestro-constellation-star' : undefined
                }
                style={{
                  transformOrigin: '0px 0px',
                  animationDuration: hoverBoost ? '1.5s' : '2.8s',
                }}
              >
                <circle
                  cx="0"
                  cy="0"
                  r={isLarge ? 7.4 : 6.2}
                  fill={`url(#starFlareHalo_${uid})`}
                />
                {/* Crisp 4-point tapered diamond star rays */}
                <path
                  d="M 0 -6.8 L 0.95 -0.95 L 6.8 0 L 0.95 0.95 L 0 6.8 L -0.95 0.95 L -6.8 0 L -0.95 -0.95 Z"
                  fill="#FFFFFF"
                  filter={effectsEnabled ? `url(#eclipseGlow_${uid})` : undefined}
                />
                <circle cx="0" cy="0" r={isLarge ? 1.55 : 1.75} fill="#FFFFFF" />
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  );

  if (isLarge) {
    const inner = (
      <div className="flex flex-col items-center gap-3 select-none">
        {emblemSvg}
      </div>
    );

    if (onLogoClick) {
      return (
        <button
          type="button"
          onClick={onLogoClick}
          title={clickTitle}
          aria-label={clickTitle || 'Maestro OS'}
          className={`group cursor-pointer bg-transparent border-0 p-2 focus:outline-none ${className}`}
        >
          {inner}
        </button>
      );
    }

    return <div className={className}>{inner}</div>;
  }

  const content = (
    <div className="inline-flex items-center gap-2.5 select-none">
      {emblemSvg}
      {shouldShowWordmark && (
        <div className="flex flex-col leading-none text-left">
          <div className="flex items-center gap-1.5">
            <span
              className={`maestro-logo-wordmark font-display font-semibold tracking-[0.18em] text-[#F5F7FF] ${
                isHeroCard ? 'text-sm sm:text-base' : 'text-[13px]'
              }`}
            >
              MAESTRO
            </span>
            <span className="maestro-logo-badge font-mono-tabular text-[9px] font-semibold tracking-[0.14em] px-1.5 py-0.5 rounded bg-white/[0.08] border border-white/20 text-[#C7D2E6]">
              OS
            </span>
          </div>
          {isHeroCard && (
            <span className="maestro-logo-subtitle font-mono-tabular text-[9px] tracking-[0.22em] text-[#C7D2E6]/75 uppercase mt-1">
              Orchestra Suite
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (onLogoClick) {
    return (
      <button
        type="button"
        onClick={onLogoClick}
        title={clickTitle}
        aria-label={clickTitle || 'Maestro OS'}
        className={`group inline-flex items-center px-1.5 py-0.5 rounded-lg cursor-pointer transition-opacity focus:outline-none ${className}`}
      >
        {content}
      </button>
    );
  }

  return <div className={`inline-flex items-center px-1.5 py-0.5 ${className}`}>{content}</div>;
}
