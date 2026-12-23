import { useEffect, useRef } from 'react';

import type { AppearanceMode, SurfaceMode } from '../utils/themes';

interface InteractiveGalaxyProps {
  effectsEnabled?: boolean;
  hoverBoost?: boolean;
  intensity?: 'gate' | 'workspace';
  appearanceMode?: AppearanceMode;
  surfaceMode?: SurfaceMode;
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

export function InteractiveGalaxy({
  effectsEnabled = true,
  hoverBoost = false,
  intensity = 'gate',
  appearanceMode = 'night',
  surfaceMode = 'galaxy',
}: InteractiveGalaxyProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverBoostRef = useRef(hoverBoost);
  hoverBoostRef.current = hoverBoost;
  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;
  const appearanceRef = useRef<AppearanceMode>(appearanceMode);
  appearanceRef.current = appearanceMode;
  const surfaceRef = useRef<SurfaceMode>(surfaceMode);
  surfaceRef.current = surfaceMode;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const animateMotion = effectsEnabled && !prefersReducedMotion;

    // 3-layer parallax starfield: crisp round luminous points (1px to 2.5px diameter)
    const stars: StarParticle[] = [];
    const layerCounts: Array<{ layer: 0 | 1 | 2; count: number }> = [
      { layer: 0, count: 165 },
      { layer: 1, count: 76 },
      { layer: 2, count: 28 },
    ];
    for (const { layer, count } of layerCounts) {
      for (let i = 0; i < count; i++) {
        // Radius 0.5px -> 1.25px so diameter is strictly 1px -> 2.5px
        const radius =
          layer === 0
            ? 0.5 + Math.random() * 0.25
            : layer === 1
              ? 0.72 + Math.random() * 0.28
              : 0.95 + Math.random() * 0.3;
        stars.push({
          nx: Math.random(),
          ny: Math.random(),
          layer,
          radius,
          baseAlpha:
            layer === 0
              ? 0.28 + Math.random() * 0.32
              : layer === 1
                ? 0.45 + Math.random() * 0.35
                : 0.68 + Math.random() * 0.3,
          phase: Math.random() * Math.PI * 2,
          twinkleSpeed: 0.85 + Math.random() * 1.75,
          isPlatinum: i % 3 === 1,
        });
      }
    }

    // 4-arm logarithmic spiral galaxy (1,600 crisp round micro-stars, 1px to 2px)
    const spiralStars: SpiralParticle[] = [];
    const armCount = 4;
    const perArm = 400;
    for (let arm = 0; arm < armCount; arm++) {
      const armOffset = (arm / armCount) * Math.PI * 2;
      for (let i = 0; i < perArm; i++) {
        const t = Math.pow((i + 1) / perArm, 0.86);
        const spiralTwist = t * Math.PI * 2.65;
        const spread = (Math.random() - 0.5) * (0.2 + t * 0.46);
        const radialJitter = (Math.random() - 0.5) * (0.04 + t * 0.09);
        spiralStars.push({
          angle: armOffset + spiralTwist + spread,
          distNorm: Math.max(0.04, 0.05 + t * 0.96 + radialJitter),
          radius: 0.48 + (1 - t * 0.5) * 0.42 + Math.random() * 0.16,
          baseAlpha: (0.14 + (1 - t) * 0.34) * (0.55 + Math.random() * 0.45),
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

    const buildBgGradient = (mode: AppearanceMode, surf: SurfaceMode) => {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      if (surf === 'editorial') {
        if (mode === 'sunset') {
          grad.addColorStop(0, '#F5F2EE');
          grad.addColorStop(1, '#EFEBE5');
        } else if (mode === 'day') {
          grad.addColorStop(0, '#F6F5F2');
          grad.addColorStop(1, '#ECECE7');
        } else {
          grad.addColorStop(0, '#F6F5F2');
          grad.addColorStop(1, '#EEEDE9');
        }
        return grad;
      }
      if (mode === 'day') {
        grad.addColorStop(0, '#EDF1F6');
        grad.addColorStop(1, '#E2E8F0');
        return grad;
      }
      if (mode === 'sunset') {
        grad.addColorStop(0, '#140F12');
        grad.addColorStop(0.58, '#191213');
        grad.addColorStop(1, '#1E1514');
        return grad;
      }
      grad.addColorStop(0, '#05070C');
      grad.addColorStop(0.58, '#070910');
      grad.addColorStop(1, '#090C14');
      return grad;
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bgGrad = buildBgGradient(appearanceRef.current, surfaceRef.current);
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
    let lastBgKey = `${appearanceRef.current}:${surfaceRef.current}`;

    const screenPts: Array<{ x: number; y: number; distToCursor: number; alpha: number }> = [];

    const drawRoundStar = (
      x: number,
      y: number,
      r: number,
      alpha: number,
      isPlatinum: boolean,
      withSoftHalo: boolean,
      mode: AppearanceMode
    ) => {
      if (mode === 'day') {
        ctx.fillStyle = `rgba(51, 65, 85, ${(alpha * 0.38).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, Math.min(1.1, r * 0.9), 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      if (withSoftHalo) {
        const haloR = r * 2.4;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, haloR);
        const rgb = mode === 'sunset' ? '224, 178, 146' : '220, 228, 244';
        grad.addColorStop(0, `rgba(${rgb}, ${(alpha * 0.72).toFixed(3)})`);
        grad.addColorStop(
          0.35,
          isPlatinum
            ? `rgba(${mode === 'sunset' ? '186, 138, 108' : '176, 192, 218'}, ${(alpha * 0.24).toFixed(3)})`
            : `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`
        );
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      const dotRgb =
        mode === 'sunset'
          ? isPlatinum
            ? '214, 176, 148'
            : '234, 210, 192'
          : isPlatinum
            ? '198, 210, 230'
            : '226, 232, 240';
      ctx.fillStyle = `rgba(${dotRgb}, ${(alpha * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      if (animateMotion) {
        elapsed += dt;
      }

      const activeMode = appearanceRef.current;
      const activeSurface = surfaceRef.current;
      const bgKey = `${activeMode}:${activeSurface}`;
      if (bgKey !== lastBgKey) {
        lastBgKey = bgKey;
        bgGrad = buildBgGradient(activeMode, activeSurface);
      }

      const pLerp = animateMotion ? 1 - Math.exp(-5.2 * dt) : 1;
      pointer.currentNormX += (pointer.targetNormX - pointer.currentNormX) * pLerp;
      pointer.currentNormY += (pointer.targetNormY - pointer.currentNormY) * pLerp;

      const targetBoost = hoverBoostRef.current ? 1 : 0;
      boostMix += (targetBoost - boostMix) * (animateMotion ? 1 - Math.exp(-6 * dt) : 1);

      const isWorkspace = intensityRef.current === 'workspace';
      const intensityScale = isWorkspace ? 0.24 : 0.46;

      ctx.fillStyle = bgGrad || (activeSurface === 'editorial' ? '#F6F5F2' : '#05070C');
      ctx.fillRect(0, 0, width, height);

      // Editorial ivory surface: flat glare-free paper with zero star clutter
      if (activeSurface === 'editorial') {
        const tintColor =
          activeMode === 'sunset'
            ? 'rgba(180, 120, 82, 0.045)'
            : activeMode === 'day'
              ? 'rgba(100, 124, 156, 0.04)'
              : 'rgba(24, 32, 44, 0.025)';
        const paperHalo = ctx.createRadialGradient(
          width * 0.5,
          height * 0.18,
          0,
          width * 0.5,
          height * 0.18,
          Math.max(width, height) * 0.65
        );
        paperHalo.addColorStop(0, tintColor);
        paperHalo.addColorStop(1, 'rgba(246, 245, 242, 0)');
        ctx.fillStyle = paperHalo;
        ctx.beginPath();
        ctx.arc(width * 0.5, height * 0.18, Math.max(width, height) * 0.65, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      // Ultra-dimmed radial nebula (strictly low-saturation for eye comfort)
      const centerX = width * 0.5 - pointer.currentNormX * 10;
      const centerY = height * (isWorkspace ? 0.48 : 0.41) - pointer.currentNormY * 7;
      const maxDim = Math.max(width, height);
      const nebRadius = maxDim * 0.44;

      const coreNebula = ctx.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        nebRadius
      );
      if (activeMode === 'day') {
        coreNebula.addColorStop(0, 'rgba(148, 163, 184, 0.08)');
        coreNebula.addColorStop(0.5, 'rgba(148, 163, 184, 0.03)');
        coreNebula.addColorStop(1, 'rgba(237, 241, 246, 0)');
      } else if (activeMode === 'sunset') {
        coreNebula.addColorStop(
          0,
          `rgba(186, 118, 76, ${(0.075 + boostMix * 0.025) * (isWorkspace ? 0.65 : 1)})`
        );
        coreNebula.addColorStop(
          0.42,
          `rgba(130, 78, 56, ${(0.032 + boostMix * 0.012) * (isWorkspace ? 0.65 : 1)})`
        );
        coreNebula.addColorStop(1, 'rgba(20, 15, 18, 0)');
      } else {
        coreNebula.addColorStop(
          0,
          `rgba(164, 178, 204, ${(0.02 + boostMix * 0.012) * intensityScale})`
        );
        coreNebula.addColorStop(
          0.38,
          `rgba(110, 126, 152, ${(0.01 + boostMix * 0.006) * intensityScale})`
        );
        coreNebula.addColorStop(1, 'rgba(5, 7, 12, 0)');
      }
      ctx.fillStyle = coreNebula;
      ctx.beginPath();
      ctx.arc(centerX, centerY, nebRadius, 0, Math.PI * 2);
      ctx.fill();

      // Secondary subtle depth veil
      const veilX = width * 0.72 - pointer.currentNormX * 8;
      const veilY = height * 0.24 - pointer.currentNormY * 6;
      const veilRadius = maxDim * 0.3;
      const veil = ctx.createRadialGradient(veilX, veilY, 0, veilX, veilY, veilRadius);
      if (activeMode === 'sunset') {
        veil.addColorStop(0, `rgba(176, 112, 74, ${0.035 * (isWorkspace ? 0.6 : 1)})`);
        veil.addColorStop(1, 'rgba(20, 15, 18, 0)');
      } else if (activeMode === 'day') {
        veil.addColorStop(0, 'rgba(203, 213, 225, 0.14)');
        veil.addColorStop(1, 'rgba(226, 232, 240, 0)');
      } else {
        veil.addColorStop(0, `rgba(120, 134, 160, ${0.012 * intensityScale})`);
        veil.addColorStop(1, 'rgba(5, 7, 12, 0)');
      }
      ctx.fillStyle = veil;
      ctx.beginPath();
      ctx.arc(veilX, veilY, veilRadius, 0, Math.PI * 2);
      ctx.fill();

      // Slowly rotating galactic spiral of crisp round stars
      const spiralRadius =
        Math.min(width, height) * ((isWorkspace ? 0.48 : 0.38) + boostMix * 0.02);
      const spiralRot = elapsed * ((isWorkspace ? 0.012 : 0.018) + boostMix * 0.01);
      const tiltCos = 1 - Math.abs(pointer.currentNormY) * 0.08;
      const tiltSkew = pointer.currentNormX * 0.05;

      ctx.save();
      ctx.globalCompositeOperation = activeMode === 'day' ? 'source-over' : 'lighter';
      for (let i = 0; i < spiralStars.length; i++) {
        const sp = spiralStars[i];
        const a = sp.angle + spiralRot;
        const r = sp.distNorm * spiralRadius;
        const rx = Math.cos(a) * r;
        const ry = Math.sin(a) * r * (0.72 * tiltCos) + rx * tiltSkew;
        const sx = centerX + rx;
        const sy = centerY + ry;

        if (sx < -10 || sx > width + 10 || sy < -10 || sy > height + 10) {
          continue;
        }

        const twinkle = animateMotion
          ? 0.84 + 0.16 * Math.sin(elapsed * 0.85 + sp.phase)
          : 0.9;
        const alpha = Math.min(
          0.72,
          sp.baseAlpha * twinkle * intensityScale * (1 + boostMix * 0.2)
        );

        drawRoundStar(sx, sy, sp.radius, alpha, sp.isPlatinum, false, activeMode);
      }

      // Advance & draw click stellar shockwave pulses (gate mode)
      for (let p = pulses.length - 1; p >= 0; p--) {
        const pulse = pulses[p];
        pulse.radius += dt * 300;
        pulse.alpha = Math.max(0, 1 - pulse.radius / pulse.maxRadius) * 0.45;

        if (pulse.radius >= pulse.maxRadius) {
          pulses.splice(p, 1);
          continue;
        }

        ctx.strokeStyle =
          activeMode === 'day'
            ? `rgba(51, 65, 85, ${(pulse.alpha * 0.3).toFixed(3)})`
            : activeMode === 'sunset'
              ? `rgba(218, 162, 124, ${(pulse.alpha * 0.42).toFixed(3)})`
              : `rgba(216, 224, 236, ${(pulse.alpha * 0.42).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw 3-layer parallax stars as crisp luminous round points (1px to 2.2px)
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
            pulseBoost = Math.max(pulseBoost, (1 - dWave / 36) * pulse.alpha * 0.85);
          }
        }

        const distCursor = pointer.active
          ? Math.hypot(sx - pointer.x, sy - pointer.y)
          : 9999;
        const cursorBoost =
          distCursor < proximityRadius
            ? Math.pow(1 - distCursor / proximityRadius, 1.5) * (isWorkspace ? 0.25 : 0.4)
            : 0;

        const twinkle = animateMotion
          ? 0.84 + 0.16 * Math.sin(elapsed * s.twinkleSpeed * 0.6 + s.phase)
          : 0.9;
        const alpha = Math.min(
          0.78,
          s.baseAlpha * twinkle * intensityScale + cursorBoost * 0.55 + pulseBoost * 0.45
        );
        const drawR = Math.min(1.15, s.radius * (1 + cursorBoost * 0.12 + pulseBoost * 0.12));

        drawRoundStar(sx, sy, drawR, alpha, s.isPlatinum, s.layer >= 1, activeMode);

        if (s.layer >= 1 && distCursor < proximityRadius) {
          screenPts.push({ x: sx, y: sy, distToCursor: distCursor, alpha });
        }
      }

      // Ephemeral translucent constellation lines near cursor (gate mode)
      if (pointer.active && screenPts.length > 0 && !isWorkspace) {
        const lineRgb =
          activeMode === 'day'
            ? '51, 65, 85'
            : activeMode === 'sunset'
              ? '218, 162, 124'
              : '216, 224, 236';
        ctx.lineWidth = 0.75;
        for (let i = 0; i < screenPts.length; i++) {
          const a = screenPts[i];
          const cursorFade = 1 - a.distToCursor / proximityRadius;
          ctx.strokeStyle = `rgba(${lineRgb}, ${(cursorFade * 0.2).toFixed(3)})`;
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
              ctx.strokeStyle = `rgba(${lineRgb}, ${(pairAlpha * 0.24).toFixed(3)})`;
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
  }, [effectsEnabled, appearanceMode, surfaceMode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none block"
    />
  );
}
