import { useEffect, useRef, useState } from 'react';
import type { LangCode } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { MaestroLogo } from './MaestroLogo';

interface SplashGateProps {
  isOpen: boolean;
  effectsEnabled: boolean;
  onUnlock: () => void;
}

interface StarParticle {
  x: number;
  y: number;
  z: number;
  size: number;
  alpha: number;
  twinkleOffset: number;
  driftVx: number;
  driftVy: number;
  isDust: boolean;
}

interface ConstellationAnchor {
  angle: number;
  radiusNorm: number;
  phase: number;
  speed: number;
  ringIdx: 0 | 1 | 2;
  ringOffset: number;
}

export function SplashGate({
  isOpen,
  effectsEnabled,
  onUnlock,
}: SplashGateProps) {
  const { lang, setLang, t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const isUnlockingRef = useRef(false);
  const isHoveredRef = useRef(false);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const [isRendered, setIsRendered] = useState(isOpen);
  const [isEntering, setIsEntering] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);

  useEffect(() => {
    isHoveredRef.current = isHovered;
  }, [isHovered]);

  // Smoothly mount & animate reverse entrance when returning to splash gate
  useEffect(() => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    if (isOpen) {
      isUnlockingRef.current = false;
      setIsUnlocking(false);
      setIsHovered(false);
      setIsRendered(true);
      setIsEntering(true);
      const raf = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setIsEntering(false);
        });
      });
      return () => window.cancelAnimationFrame(raf);
    }

    return undefined;
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  // Animated deep-space canvas: twinkling starfield + dynamic constellation mesh linked to the 3 orbital rings
  useEffect(() => {
    if (!isRendered) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const starCount = effectsEnabled ? 175 : 52;
    const particles: StarParticle[] = Array.from({ length: starCount }, (_, i) => {
      const isDust = i % 4 === 0;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        z: 0.25 + Math.random() * 0.9,
        size: isDust ? 1.8 + Math.random() * 1.4 : 0.7 + Math.random() * 1.3,
        alpha: isDust ? 0.14 + Math.random() * 0.18 : 0.35 + Math.random() * 0.6,
        twinkleOffset: Math.random() * Math.PI * 2,
        driftVx: (Math.random() - 0.5) * (isDust ? 0.14 : 0.05),
        driftVy: (Math.random() - 0.5) * (isDust ? 0.12 : 0.04),
        isDust,
      };
    });

    // Celestial constellation nodes linking ambient space directly to the 3 elliptical rings around Maestro
    const anchors: ConstellationAnchor[] = Array.from({ length: 18 }, (_, i) => ({
      angle: (i / 18) * Math.PI * 2 + (i % 2 === 0 ? 0.14 : -0.1),
      radiusNorm: 0.28 + (i % 3) * 0.085 + (i % 5) * 0.022,
      phase: i * 0.9,
      speed: 0.28 + (i % 4) * 0.08,
      ringIdx: (i % 3) as 0 | 1 | 2,
      ringOffset: (i * Math.PI) / 4.5,
    }));

    const drawStaticOnce = () => {
      ctx.fillStyle = '#010103';
      ctx.fillRect(0, 0, width, height);
      for (const p of particles) {
        ctx.fillStyle = `rgba(228, 228, 231, ${p.alpha * 0.75})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (!effectsEnabled) {
      drawStaticOnce();
      return () => window.removeEventListener('resize', resize);
    }

    let warpFactor = 0;
    let hoverGlow = 0;

    // Ellipse parameters matching the 3 CSS orbital rings cleanly
    const getRingRadii = () => {
      const isMobile = width < 640;
      const scaleFit = Math.min(1, width / 640);
      if (isMobile) {
        return [
          { rx: 152 * scaleFit, ry: 58 * scaleFit, tilt: (-18 * Math.PI) / 180 },
          { rx: 180 * scaleFit, ry: 71 * scaleFit, tilt: (14 * Math.PI) / 180 },
          { rx: 205 * scaleFit, ry: 84 * scaleFit, tilt: (42 * Math.PI) / 180 },
        ];
      }
      return [
        { rx: 215, ry: 79, tilt: (-18 * Math.PI) / 180 },
        { rx: 255, ry: 96, tilt: (14 * Math.PI) / 180 },
        { rx: 290, ry: 112, tilt: (42 * Math.PI) / 180 },
      ];
    };

    const render = (now: number) => {
      const timeSec = now * 0.001;
      const cx = width / 2;
      const cy = height / 2;

      if (isUnlockingRef.current) {
        warpFactor = Math.min(1, warpFactor + 0.048);
      } else {
        warpFactor = Math.max(0, warpFactor - 0.05);
      }

      const targetHover = isHoveredRef.current ? 1 : 0;
      hoverGlow += (targetHover - hoverGlow) * 0.08;

      ctx.fillStyle = warpFactor > 0.1 ? 'rgba(1, 1, 3, 0.36)' : '#010103';
      ctx.fillRect(0, 0, width, height);

      // Monochrome silver galactic dust core haze
      const radialGrad = ctx.createRadialGradient(
        cx,
        cy,
        24,
        cx,
        cy,
        Math.max(width, height) * 0.48
      );
      radialGrad.addColorStop(0, `rgba(228, 228, 231, ${(0.07 + 0.04 * hoverGlow).toFixed(3)})`);
      radialGrad.addColorStop(0.45, 'rgba(161, 161, 170, 0.028)');
      radialGrad.addColorStop(1, 'rgba(1, 1, 3, 0)');
      ctx.fillStyle = radialGrad;
      ctx.fillRect(0, 0, width, height);

      // Background twinkling starfield & warp streak pass
      for (const p of particles) {
        if (warpFactor > 0.01) {
          const dx = p.x - cx;
          const dy = p.y - cy;
          const dist = Math.hypot(dx, dy) || 1;
          const speed = (7 + 30 * warpFactor) * p.z;
          const nextX = p.x + (dx / dist) * speed;
          const nextY = p.y + (dy / dist) * speed;

          ctx.strokeStyle = `rgba(244, 244, 245, ${Math.min(0.92, p.alpha + 0.25)})`;
          ctx.lineWidth = Math.max(0.8, p.size * 0.85);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(nextX, nextY);
          ctx.stroke();

          p.x = nextX;
          p.y = nextY;
          if (p.x < -30 || p.x > width + 30 || p.y < -30 || p.y > height + 30) {
            const angle = Math.random() * Math.PI * 2;
            const spawnR = 16 + Math.random() * 90;
            p.x = cx + Math.cos(angle) * spawnR;
            p.y = cy + Math.sin(angle) * spawnR;
          }
        } else {
          p.x = (p.x + p.driftVx + width) % width;
          p.y = (p.y + p.driftVy + height) % height;
          const twinkle =
            0.55 + 0.45 * Math.sin(timeSec * (p.isDust ? 0.9 : 2.1) + p.twinkleOffset);
          ctx.fillStyle = `rgba(244, 244, 245, ${(p.alpha * twinkle).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Dynamic Constellation & Orbital Ring Linkage Layer
      const constellationFade = Math.max(0, 1 - warpFactor * 2.2);
      if (constellationFade > 0.02) {
        const minDim = Math.min(width, height);
        const rings = getRingRadii();
        const ptr = pointerRef.current;

        const starNodes = anchors.map((a) => {
          const driftAngle = a.angle + Math.sin(timeSec * a.speed + a.phase) * 0.045;
          const dist = minDim * a.radiusNorm + Math.cos(timeSec * 0.4 + a.phase) * 6;
          const sx = cx + Math.cos(driftAngle) * dist * 1.18;
          const sy = cy + Math.sin(driftAngle) * dist * 0.88 - 18;

          const ring = rings[a.ringIdx];
          const orbDir = a.ringIdx === 1 ? -1 : 1;
          const orbSpeed = (0.14 + 0.14 * hoverGlow) * orbDir;
          const theta = a.ringOffset + timeSec * orbSpeed;
          const lx = Math.cos(theta) * ring.rx;
          const ly = Math.sin(theta) * ring.ry;
          const rx = cx + lx * Math.cos(ring.tilt) - ly * Math.sin(ring.tilt);
          const ry = cy + lx * Math.sin(ring.tilt) + ly * Math.cos(ring.tilt) - 18;

          const nearMouse =
            ptr.active
              ? Math.max(0, 1 - Math.hypot(sx - ptr.x, sy - ptr.y) / 180)
              : 0;
          const nodeLight = Math.min(1, 0.3 + 0.55 * hoverGlow + 0.65 * nearMouse);

          return { sx, sy, rx, ry, nodeLight };
        });

        // 1. Fine geometric constellation filaments between adjacent celestial nodes
        ctx.lineWidth = 0.75;
        for (let i = 0; i < starNodes.length; i += 1) {
          const a = starNodes[i];
          const b = starNodes[(i + 1) % starNodes.length];
          const c = starNodes[(i + 3) % starNodes.length];

          const abLineAlpha =
            (0.08 + 0.14 * Math.max(a.nodeLight, b.nodeLight)) * constellationFade;
          ctx.strokeStyle = `rgba(228, 228, 231, ${abLineAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          ctx.stroke();

          if (i % 2 === 0) {
            const acLineAlpha =
              (0.06 + 0.11 * Math.max(a.nodeLight, c.nodeLight)) * constellationFade;
            ctx.strokeStyle = `rgba(212, 212, 216, ${acLineAlpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(c.sx, c.sy);
            ctx.stroke();
          }

          // 2. Spatial bridge linking ambient constellation stars to orbiting points on the 3 Maestro rings
          const bridgeAlpha = (0.09 + 0.21 * a.nodeLight) * constellationFade;
          ctx.strokeStyle = `rgba(244, 244, 245, ${bridgeAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(a.rx, a.ry);
          ctx.stroke();
        }

        // 3. Illuminated constellation vertices & orbital anchor points
        for (const node of starNodes) {
          const glowR = 5 + node.nodeLight * 7;
          const g = ctx.createRadialGradient(node.sx, node.sy, 0.5, node.sx, node.sy, glowR);
          g.addColorStop(
            0,
            `rgba(255, 255, 255, ${(node.nodeLight * 0.85 * constellationFade).toFixed(3)})`
          );
          g.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(node.sx, node.sy, glowR, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(255, 255, 255, ${(Math.min(0.95, 0.38 + node.nodeLight * 0.6) * constellationFade).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(node.sx, node.sy, 1.35 + node.nodeLight * 0.85, 0, Math.PI * 2);
          ctx.fill();

          // Tiny orbiting node anchored on the ring itself
          ctx.fillStyle = `rgba(244, 244, 245, ${(Math.min(0.9, 0.26 + hoverGlow * 0.5) * constellationFade).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(node.rx, node.ry, 1.15 + hoverGlow * 0.65, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [isRendered, effectsEnabled]);

  function triggerUnlock() {
    if (isUnlockingRef.current) return;
    isUnlockingRef.current = true;
    setIsUnlocking(true);

    if (effectsEnabled) {
      revealTimerRef.current = window.setTimeout(() => {
        revealTimerRef.current = null;
        onUnlock();
      }, 450);
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        setIsRendered(false);
      }, 860);
    } else {
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        onUnlock();
        setIsRendered(false);
      }, 220);
    }
  }

  if (!isRendered) return null;

  const containerStyle: React.CSSProperties = effectsEnabled
    ? isUnlocking
      ? {
          opacity: 0,
          pointerEvents: 'none',
          transition: 'opacity 400ms ease 450ms',
        }
      : isEntering
        ? { opacity: 0 }
        : {
            opacity: 1,
            transition: 'opacity 420ms ease',
          }
    : {
        opacity: isUnlocking || isEntering ? 0 : 1,
        pointerEvents: isUnlocking ? 'none' : 'auto',
        transition: 'opacity 220ms ease',
      };

  return (
    <div
      id="splash-gate"
      role="dialog"
      aria-modal="true"
      aria-label="MAESTRO OS"
      onMouseMove={(e) => {
        pointerRef.current = { x: e.clientX, y: e.clientY, active: true };
      }}
      onMouseLeave={() => {
        pointerRef.current.active = false;
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerUnlock();
        }
      }}
      style={containerStyle}
      className="fixed inset-0 z-95 bg-[#010103] flex flex-col items-center justify-center overflow-hidden select-none px-4"
    >
      {/* Background deep-space starfield & dynamic constellation canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Top-right discrete Language Switcher (FR | EN | 中文) */}
      <div
        role="group"
        aria-label="Language"
        onClick={(e) => e.stopPropagation()}
        className="fixed top-4 right-4 sm:top-5 sm:right-6 z-20 bg-[#07080d]/85 border border-white/12 rounded-lg p-0.5 flex items-center shadow-lg"
      >
        {(
          [
            { code: 'fr', label: 'FR' },
            { code: 'en', label: 'EN' },
            { code: 'zh', label: '中文' },
          ] as Array<{ code: LangCode; label: string }>
        ).map((item) => (
          <button
            key={item.code}
            type="button"
            onClick={() => setLang(item.code)}
            className={`font-mono-tabular px-2.5 py-1.5 rounded-md text-[10px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              lang === item.code
                ? 'bg-white text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Central Cosmic Orbit Rings + Interactive Maestro Emblem */}
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`relative z-10 flex flex-col items-center justify-center max-w-full ${
          isHovered ? 'splash-hovered' : ''
        }`}
      >
        {/* 3 thin rotating elliptical silver orbital rings */}
        <div
          aria-hidden="true"
          style={{
            opacity: isUnlocking || isEntering ? 0 : 1,
            transform: isUnlocking
              ? 'scale(1.35)'
              : isEntering
                ? 'scale(1.14)'
                : 'scale(1)',
            transition: 'opacity 520ms ease, transform 650ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span
            style={{ ['--orbit-tilt' as string]: '-18deg' }}
            className="splash-ring-1 absolute w-[min(84vw,430px)] h-[min(31vw,158px)] rounded-full border border-zinc-200/22"
          />
          <span
            style={{ ['--orbit-tilt' as string]: '14deg' }}
            className="splash-ring-2 absolute w-[min(92vw,510px)] h-[min(36vw,192px)] rounded-full border border-zinc-300/16"
          />
          <span
            style={{ ['--orbit-tilt' as string]: '42deg' }}
            className="splash-ring-3 absolute w-[min(96vw,580px)] h-[min(40vw,224px)] rounded-full border border-white/10"
          />
        </div>

        {/* Unlock Shockwave + Baton Light Arc (0–300ms / 0–820ms in Très Visuel mode) */}
        {isUnlocking && effectsEnabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <span className="splash-shockwave-anim absolute w-[180px] h-[180px] rounded-full border-2 border-white/80 shadow-[0_0_44px_rgba(255,255,255,0.65)]" />
            <span className="splash-baton-sweep-anim absolute w-[340px] h-[3px] rounded-full bg-gradient-to-r from-transparent via-white to-transparent shadow-[0_0_26px_rgba(255,255,255,0.95)]" />
          </div>
        )}

        {/* Clickable Maestro Center Emblem */}
        <div
          style={{
            transform: isUnlocking
              ? 'scale(1.28)'
              : isEntering
                ? 'scale(0.92)'
                : isHovered
                  ? 'scale(1.05)'
                  : 'scale(1)',
            opacity: isUnlocking || isEntering ? 0 : 1,
            transition: effectsEnabled
              ? 'transform 680ms cubic-bezier(0.16, 1, 0.3, 1), opacity 550ms ease'
              : 'opacity 220ms ease',
          }}
        >
          <MaestroLogo
            variant="splash"
            effectsEnabled={effectsEnabled}
            hoverBoost={isHovered}
            onLogoClick={triggerUnlock}
            clickTitle={t('splash.prompt')}
          />
        </div>

        {/* Subtle breathing invitation text */}
        <button
          type="button"
          onClick={triggerUnlock}
          style={{
            opacity: isUnlocking || isEntering ? 0 : undefined,
            transition: 'opacity 260ms ease',
          }}
          className="splash-prompt-text mt-3 sm:mt-4 px-3 py-2 font-mono-tabular text-[10px] sm:text-xs tracking-[0.22em] sm:tracking-[0.28em] uppercase text-zinc-300 hover:text-white cursor-pointer bg-transparent border-none text-center max-w-[90vw]"
        >
          {t('splash.prompt')}
        </button>
      </div>
    </div>
  );
}
