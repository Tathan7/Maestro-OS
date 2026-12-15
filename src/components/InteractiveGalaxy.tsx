import { useEffect, useRef } from 'react';

interface InteractiveGalaxyProps {
  effectsEnabled?: boolean;
  hoverBoost?: boolean;
  intensity?: 'gate' | 'workspace';
}

interface StarParticle {
  nx: number;
  ny: number;
  layer: 0 | 1 | 2;
  radius: number;
  baseAlpha: number;
  phase: number;
  twinkleSpeed: number;
  isPlatinum: boolean;
  flare: boolean;
}

interface SpiralParticle {
  angle: number;
  distNorm: number;
  radius: number;
  baseAlpha: number;
  phase: number;
  isPlatinum: boolean;
}

interface ShockwavePulse {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

function createStarSprite(isPlatinum: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (isPlatinum) {
    grad.addColorStop(0, 'rgba(226, 232, 240, 0.88)');
    grad.addColorStop(0.18, 'rgba(186, 200, 224, 0.68)');
    grad.addColorStop(0.48, 'rgba(148, 163, 184, 0.16)');
    grad.addColorStop(0.8, 'rgba(120, 140, 175, 0.03)');
    grad.addColorStop(1, 'rgba(10, 12, 18, 0)');
  } else {
    grad.addColorStop(0, 'rgba(241, 245, 249, 0.90)');
    grad.addColorStop(0.16, 'rgba(226, 232, 240, 0.72)');
    grad.addColorStop(0.45, 'rgba(199, 210, 230, 0.18)');
    grad.addColorStop(0.78, 'rgba(148, 163, 184, 0.04)');
    grad.addColorStop(1, 'rgba(10, 12, 18, 0)');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

export function InteractiveGalaxy({
  effectsEnabled = true,
  hoverBoost = false,
  intensity = 'gate',
}: InteractiveGalaxyProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverBoostRef = useRef(hoverBoost);
  hoverBoostRef.current = hoverBoost;
  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const animateMotion = effectsEnabled && !prefersReducedMotion;

    const whiteSprite = createStarSprite(false);
    const platinumSprite = createStarSprite(true);

    // 3-layer parallax starfield: dust, medium halo stars, bright twinkling beacon stars
    const stars: StarParticle[] = [];
    const layerCounts: Array<{ layer: 0 | 1 | 2; count: number }> = [
      { layer: 0, count: 165 },
      { layer: 1, count: 76 },
      { layer: 2, count: 28 },
    ];
    for (const { layer, count } of layerCounts) {
      for (let i = 0; i < count; i++) {
        const radius =
          layer === 0
            ? 0.8 + Math.random() * 0.85
            : layer === 1
              ? 1.55 + Math.random() * 1.25
              : 2.5 + Math.random() * 1.5;
        stars.push({
          nx: Math.random(),
          ny: Math.random(),
          layer,
          radius,
          baseAlpha:
            layer === 0
              ? 0.26 + Math.random() * 0.34
              : layer === 1
                ? 0.42 + Math.random() * 0.38
                : 0.68 + Math.random() * 0.32,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 0.85 + Math.random() * 1.75,
          isPlatinum: i % 3 === 1,
          flare: layer === 2 && i % 3 === 0,
        });
      }
    }

    // 4-arm logarithmic spiral galaxy (2,000 soft round micro-stars)
    const spiralStars: SpiralParticle[] = [];
    const armCount = 4;
    const perArm = 500;
    for (let arm = 0; arm < armCount; arm++) {
      const armOffset = (arm / armCount) * Math.PI * 2;
      for (let i = 0; i < perArm; i++) {
        const t = Math.pow((i + 1) / perArm, 0.86);
        const spiralTwist = t * Math.PI * 2.65;
        const spread = (Math.random() - 0.5) * (0.20 + t * 0.46);
        const radialJitter = (Math.random() - 0.5) * (0.04 + t * 0.09);
        spiralStars.push({
          angle: armOffset + spiralTwist + spread,
          distNorm: Math.max(0.04, 0.05 + t * 0.96 + radialJitter),
          radius: 0.42 + (1 - t * 0.58) * 0.88 + Math.random() * 0.32,
          baseAlpha: (0.12 + (1 - t) * 0.36) * (0.5 + Math.random() * 0.5),
          phase: Math.random() * Math.PI * 2,
          isPlatinum: (arm + i) % 3 !== 0,
        });
      }
    }

    const pulses: ShockwavePulse[] = [];
    const pointer = {
      x: -9999,
      y: -9999,
      active: false,
      targetNormX: 0,
      targetNormY: 0,
      currentNormX: 0,
      currentNormY: 0,
    };

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let bgGrad: CanvasGradient | null = null;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, '#0A0C12');
      bgGrad.addColorStop(0.55, '#0D1018');
      bgGrad.addColorStop(1, '#0F131C');
    };
    resize();

    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
      pointer.targetNormX = (e.clientX / Math.max(1, width) - 0.5) * 2;
      pointer.targetNormY = (e.clientY / Math.max(1, height) - 0.5) * 2;
    };

    const onPointerLeave = () => {
      pointer.active = false;
      pointer.targetNormX = 0;
      pointer.targetNormY = 0;
    };

    const onWindowClick = (e: MouseEvent) => {
      if (!animateMotion || intensityRef.current === 'workspace') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, input, label, select, textarea')) {
        return;
      }
      pulses.push({
        x: e.clientX,
        y: e.clientY,
        radius: 6,
        maxRadius: Math.min(340, Math.max(190, Math.min(width, height) * 0.36)),
        alpha: 0.72,
      });
      if (pulses.length > 6) {
        pulses.shift();
      }
    };

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    window.addEventListener('click', onWindowClick, { passive: true });

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let boostMix = 0;

    const screenPts: Array<{ x: number; y: number; distToCursor: number; alpha: number }> = [];

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      if (animateMotion) {
        elapsed += dt;
      }

      const pLerp = animateMotion ? 1 - Math.exp(-5.2 * dt) : 1;
      pointer.currentNormX += (pointer.targetNormX - pointer.currentNormX) * pLerp;
      pointer.currentNormY += (pointer.targetNormY - pointer.currentNormY) * pLerp;

      const targetBoost = hoverBoostRef.current ? 1 : 0;
      boostMix += (targetBoost - boostMix) * (animateMotion ? 1 - Math.exp(-6 * dt) : 1);

      const isWorkspace = intensityRef.current === 'workspace';
      const intensityScale = isWorkspace ? 0.34 : 0.62;

      // Soft restful night gradient #0A0C12 -> #0F131C
      ctx.fillStyle = bgGrad || '#0A0C12';
      ctx.fillRect(0, 0, width, height);

      // Subtle cool grey-silver & muted stellar haze
      const centerX = width * 0.5 - pointer.currentNormX * 12;
      const centerY = height * (isWorkspace ? 0.48 : 0.41) - pointer.currentNormY * 9;
      const maxDim = Math.max(width, height);

      const coreNebula = ctx.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        maxDim * 0.46
      );
      coreNebula.addColorStop(
        0,
        `rgba(203, 213, 225, ${(0.045 + boostMix * 0.025) * intensityScale})`
      );
      coreNebula.addColorStop(
        0.38,
        `rgba(148, 163, 184, ${(0.024 + boostMix * 0.015) * intensityScale})`
      );
      coreNebula.addColorStop(0.74, 'rgba(18, 22, 33, 0.014)');
      coreNebula.addColorStop(1, 'rgba(10, 12, 18, 0)');
      ctx.fillStyle = coreNebula;
      ctx.fillRect(0, 0, width, height);

      // Secondary faint cool silver veil offset for cosmic depth
      const veilX = width * 0.72 - pointer.currentNormX * 8;
      const veilY = height * 0.24 - pointer.currentNormY * 6;
      const veil = ctx.createRadialGradient(veilX, veilY, 0, veilX, veilY, maxDim * 0.34);
      veil.addColorStop(0, `rgba(148, 163, 184, ${0.018 * intensityScale})`);
      veil.addColorStop(1, 'rgba(10, 12, 18, 0)');
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, width, height);

      // Slowly rotating 2,000-star galactic spiral (calm & non-fatiguing)
      const spiralRadius =
        Math.min(width, height) * ((isWorkspace ? 0.48 : 0.38) + boostMix * 0.02);
      const spiralRot = elapsed * ((isWorkspace ? 0.014 : 0.022) + boostMix * 0.014);
      const tiltCos = 1 - Math.abs(pointer.currentNormY) * 0.08;
      const tiltSkew = pointer.currentNormX * 0.05;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < spiralStars.length; i++) {
        const sp = spiralStars[i];
        const a = sp.angle + spiralRot;
        const r = sp.distNorm * spiralRadius;
        const rx = Math.cos(a) * r;
        const ry = Math.sin(a) * r * (0.72 * tiltCos) + rx * tiltSkew;
        const sx = centerX + rx;
        const sy = centerY + ry;

        if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) {
          continue;
        }

        const twinkle = animateMotion
          ? 0.84 + 0.16 * Math.sin(elapsed * 0.85 + sp.phase)
          : 0.9;
        const alpha = Math.min(
          0.75,
          sp.baseAlpha * twinkle * intensityScale * (1 + boostMix * 0.2)
        );
        const drawSize = sp.radius * 4.4;

        ctx.globalAlpha = alpha;
        ctx.drawImage(
          sp.isPlatinum ? platinumSprite : whiteSprite,
          sx - drawSize * 0.5,
          sy - drawSize * 0.5,
          drawSize,
          drawSize
        );
      }

      // Advance & draw click stellar shockwave pulses (gate mode)
      for (let p = pulses.length - 1; p >= 0; p--) {
        const pulse = pulses[p];
        pulse.radius += dt * 300;
        pulse.alpha = Math.max(0, 1 - pulse.radius / pulse.maxRadius) * 0.65;

        if (pulse.radius >= pulse.maxRadius) {
          pulses.splice(p, 1);
          continue;
        }

        ctx.globalAlpha = pulse.alpha * 0.55;
        ctx.strokeStyle = 'rgba(235, 242, 255, 0.85)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw 3-layer parallax stars & collect screen coordinates for cursor constellations
      screenPts.length = 0;
      const proximityRadius = isWorkspace ? 115 : 145;

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const pFactor = s.layer === 0 ? 12 : s.layer === 1 ? 28 : 48;
        const driftX = animateMotion
          ? elapsed * (s.layer === 0 ? 1.1 : s.layer === 1 ? 2.0 : 3.0)
          : 0;

        const sx =
          ((s.nx * width + driftX - pointer.currentNormX * pFactor) % width + width) % width;
        const sy =
          ((s.ny * height - pointer.currentNormY * pFactor * 0.8) % height + height) % height;

        let pulseBoost = 0;
        for (let p = 0; p < pulses.length; p++) {
          const pulse = pulses[p];
          const dWave = Math.abs(Math.hypot(sx - pulse.x, sy - pulse.y) - pulse.radius);
          if (dWave < 36) {
            pulseBoost = Math.max(pulseBoost, (1 - dWave / 36) * pulse.alpha * 1.15);
          }
        }

        const distCursor = pointer.active
          ? Math.hypot(sx - pointer.x, sy - pointer.y)
          : 9999;
        const cursorBoost =
          distCursor < proximityRadius
            ? Math.pow(1 - distCursor / proximityRadius, 1.5) * (isWorkspace ? 0.35 : 0.55)
            : 0;

        const twinkle = animateMotion
          ? 0.82 + 0.18 * Math.sin(elapsed * s.twinkleSpeed * 0.65 + s.phase)
          : 0.9;
        const alpha = Math.min(
          0.85,
          s.baseAlpha * twinkle * intensityScale + cursorBoost * 0.7 + pulseBoost * 0.6
        );
        const drawR = s.radius * (1 + cursorBoost * 0.25 + pulseBoost * 0.3);
        const drawSize = drawR * 5.2;

        ctx.globalAlpha = alpha;
        ctx.drawImage(
          s.isPlatinum ? platinumSprite : whiteSprite,
          sx - drawSize * 0.5,
          sy - drawSize * 0.5,
          drawSize,
          drawSize
        );

        // Subtle 4-point star cross flare on bright foreground stars (gate only for calm workspace readability)
        if (s.flare && !isWorkspace) {
          const flareLen = drawR * 3.1;
          ctx.globalAlpha = alpha * 0.42;
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.82)';
          ctx.lineWidth = 0.65;
          ctx.beginPath();
          ctx.moveTo(sx - flareLen, sy);
          ctx.lineTo(sx + flareLen, sy);
          ctx.moveTo(sx, sy - flareLen);
          ctx.lineTo(sx, sy + flareLen);
          ctx.stroke();
        }

        if (s.layer >= 1 && distCursor < proximityRadius) {
          screenPts.push({ x: sx, y: sy, distToCursor: distCursor, alpha });
        }
      }

      // Ephemeral translucent constellation lines near cursor
      if (pointer.active && screenPts.length > 0 && !isWorkspace) {
        ctx.lineWidth = 0.8;
        for (let i = 0; i < screenPts.length; i++) {
          const a = screenPts[i];
          const cursorFade = 1 - a.distToCursor / proximityRadius;
          ctx.globalAlpha = cursorFade * 0.28;
          ctx.strokeStyle = 'rgba(235, 242, 255, 0.85)';
          ctx.beginPath();
          ctx.moveTo(pointer.x, pointer.y);
          ctx.lineTo(a.x, a.y);
          ctx.stroke();

          for (let j = i + 1; j < screenPts.length; j++) {
            const b = screenPts[j];
            const pairDist = Math.hypot(a.x - b.x, a.y - b.y);
            if (pairDist < 105) {
              const pairAlpha =
                (1 - pairDist / 105) *
                Math.min(cursorFade, 1 - b.distToCursor / proximityRadius);
              ctx.globalAlpha = pairAlpha * 0.34;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }
      }

      ctx.restore();

      if (animateMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('click', onWindowClick);
    };
  }, [effectsEnabled]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none block"
    />
  );
}
