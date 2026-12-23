interface MozartAvatarProps {
  isThinking?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export function MozartAvatar({
  isThinking = false,
  size = 'md',
  className = '',
}: MozartAvatarProps) {
  const boxSize =
    size === 'xs'
      ? 'w-5 h-5'
      : size === 'sm'
        ? 'w-7 h-7'
        : size === 'lg'
          ? 'w-10 h-10'
          : 'w-9 h-9';
  const coreSize =
    size === 'xs'
      ? 'w-2 h-2'
      : size === 'sm'
        ? 'w-3 h-3'
        : size === 'lg'
          ? 'w-4 h-4'
          : 'w-3.5 h-3.5';

  return (
    <div
      aria-hidden="true"
      className={`relative shrink-0 inline-flex items-center justify-center rounded-full select-none transition-all duration-300 ${boxSize} ${className}`}
    >
      {/* Galactic silver-white thinking halo */}
      <span
        style={{
          background: isThinking
            ? 'radial-gradient(circle, rgba(245,247,255,0.42) 0%, rgba(199,210,230,0.16) 52%, transparent 74%)'
            : 'radial-gradient(circle, rgba(245,247,255,0.18) 0%, rgba(199,210,230,0.06) 55%, transparent 75%)',
          boxShadow: isThinking
            ? '0 0 20px rgba(245,247,255,0.48)'
            : '0 0 10px rgba(199,210,230,0.20)',
        }}
        className={`absolute inset-0 rounded-full transition-all duration-300 ${
          isThinking ? 'scale-125 opacity-100' : 'scale-100 opacity-85'
        }`}
      />

      {/* Luminous white/platinum outer orbital ring */}
      <span
        className={`absolute inset-[2px] rounded-full border bg-black/50 backdrop-blur-md transition-colors duration-300 ${
          isThinking
            ? 'mozart-ring-thinking border-[#FFFFFF]/80'
            : 'mozart-ring-slow border-[#F5F7FF]/35'
        }`}
      >
        <span
          className={`absolute -top-[2px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full transition-colors duration-300 ${
            isThinking
              ? 'bg-[#FFFFFF] shadow-[0_0_8px_#FFFFFF]'
              : 'bg-[#F5F7FF] shadow-[0_0_5px_rgba(245,247,255,0.8)]'
          }`}
        />
      </span>

      {/* Tilted inner counter-rotating platinum ring */}
      <span
        style={{ transform: 'rotate(48deg)' }}
        className="absolute inset-[5px] rounded-full overflow-visible pointer-events-none"
      >
        <span
          className={`block w-full h-full rounded-full border transition-colors duration-300 ${
            isThinking
              ? 'mozart-ring-thinking-rev border-[#C7D2E6]/95'
              : 'mozart-ring-slow-rev border-[#C7D2E6]/45'
          }`}
        >
          <span className="absolute -bottom-[1.5px] left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[#F5F7FF]" />
        </span>
      </span>

      {/* Obsidian black / liquid-glass core orb */}
      <span
        style={{
          background: isThinking
            ? 'radial-gradient(circle at 30% 28%, rgba(255,255,255,0.92) 0%, #3E4C66 26%, #0B0F1A 64%, #020307 100%)'
            : 'radial-gradient(circle at 30% 28%, rgba(245,247,255,0.78) 0%, #273145 28%, #070A12 68%, #020307 100%)',
          boxShadow: isThinking
            ? '0 0 12px rgba(245,247,255,0.62), inset 0 1px 2px rgba(255,255,255,0.85)'
            : '0 0 8px rgba(199,210,230,0.34), inset 0 1px 1.5px rgba(245,247,255,0.68)',
        }}
        className={`relative z-10 rounded-full border border-white/30 transition-transform duration-300 ${coreSize} ${
          isThinking ? 'scale-110' : 'scale-100'
        }`}
      />
    </div>
  );
}
