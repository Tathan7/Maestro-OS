import { useEffect, useRef, useState } from 'react';
import {
  Gamepad2,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { LangCode } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { THEMES, type AppThemeKey } from '../utils/themes';
import { useIsLightUi } from '../utils/vocabularyMode';

interface RobotMiniGameModalProps {
  isOpen: boolean;
  themeKey: AppThemeKey;
  onClose: () => void;
}

type GamePhase = 'ready' | 'playing' | 'paused' | 'gameover';

interface Orb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  kind: 'energy' | 'gold';
  life: number;
  maxLife: number;
  phase: number;
}

interface Hazard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rot: number;
  rotSpeed: number;
  spawnTimer: number; // telegraph duration before solid
  kind: 'asteroid' | 'drone';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const BEST_SCORE_KEY = 'maestro_robot_game_best_v1';

const GAME_COPY: Record<
  LangCode,
  {
    title: string;
    subtitle: string;
    score: string;
    best: string;
    wave: string;
    combo: string;
    dash: string;
    lives: string;
    controlsTitle: string;
    up: string;
    left: string;
    down: string;
    right: string;
    dashKey: string;
    startBtn: string;
    resumeBtn: string;
    restartBtn: string;
    pauseBtn: string;
    closeBtn: string;
    readyDesc: string;
    pausedTitle: string;
    gameOverTitle: string;
    newBest: string;
    shieldPop: string;
    hitPop: string;
    mute: string;
    unmute: string;
  }
> = {
  fr: {
    title: 'Maestro Robot',
    subtitle: 'Collecte orbitale · Q, S, D, Z',
    score: 'Score',
    best: 'Record',
    wave: 'Vague',
    combo: 'Combo',
    dash: 'Turbo',
    lives: 'Vies',
    controlsTitle: 'Déplacement',
    up: 'Haut',
    left: 'Gauche',
    down: 'Bas',
    right: 'Droite',
    dashKey: 'Espace · Turbo',
    startBtn: 'Lancer la partie',
    resumeBtn: 'Reprendre',
    restartBtn: 'Rejouer',
    pauseBtn: 'Pause',
    closeBtn: 'Fermer',
    readyDesc:
      'Pilotez le robot avec Z, Q, S, D. Attrapez les orbes lumineux pour monter le combo, prenez les noyaux dorés pour un bouclier et évitez les drones rouges.',
    pausedTitle: 'En pause',
    gameOverTitle: 'Partie terminée',
    newBest: 'Nouveau record',
    shieldPop: 'BOUCLIER',
    hitPop: '-1 VIE',
    mute: 'Couper le son',
    unmute: 'Activer le son',
  },
  en: {
    title: 'Maestro Robot',
    subtitle: 'Orbital Collector · Q, S, D, Z',
    score: 'Score',
    best: 'Best',
    wave: 'Wave',
    combo: 'Combo',
    dash: 'Dash',
    lives: 'Lives',
    controlsTitle: 'Movement',
    up: 'Up',
    left: 'Left',
    down: 'Down',
    right: 'Right',
    dashKey: 'Space · Dash',
    startBtn: 'Start game',
    resumeBtn: 'Resume',
    restartBtn: 'Play again',
    pauseBtn: 'Pause',
    closeBtn: 'Close',
    readyDesc:
      'Pilot the robot with Z, Q, S, D (or Arrows). Collect energy orbs to chain combos, grab golden cores for a shield, and dodge red drones.',
    pausedTitle: 'Paused',
    gameOverTitle: 'Game over',
    newBest: 'New best',
    shieldPop: 'SHIELD',
    hitPop: '-1 LIFE',
    mute: 'Mute sound',
    unmute: 'Enable sound',
  },
  zh: {
    title: 'Maestro 机器人',
    subtitle: '轨道收集 · Q, S, D, Z',
    score: '得分',
    best: '最高',
    wave: '波次',
    combo: '连击',
    dash: '冲刺',
    lives: '生命',
    controlsTitle: '移动',
    up: '上',
    left: '左',
    down: '下',
    right: '右',
    dashKey: '空格 · 冲刺',
    startBtn: '开始游戏',
    resumeBtn: '继续',
    restartBtn: '再来一局',
    pauseBtn: '暂停',
    closeBtn: '关闭',
    readyDesc:
      '使用 Z、Q、S、D（或方向键）操控机器人。收集能量球提升连击，拾取金色核心获得护盾，躲避红色无人机。',
    pausedTitle: '已暂停',
    gameOverTitle: '游戏结束',
    newBest: '新纪录',
    shieldPop: '护盾',
    hitPop: '-1 生命',
    mute: '静音',
    unmute: '开启音效',
  },
};

function loadBestScore(): number {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(value: number): void {
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(value));
  } catch {
    // Ignore storage write errors
  }
}

function playSynthTone(
  ctx: AudioContext | null,
  freq: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  slideTo?: number
): void {
  if (!ctx || ctx.state === 'suspended') return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // Ignore audio errors
  }
}

const ARENA_W = 860;
const ARENA_H = 500;

export function RobotMiniGameModal({
  isOpen,
  themeKey,
  onClose,
}: RobotMiniGameModalProps) {
  const { lang } = useI18n();
  const isLight = useIsLightUi();
  const copy = GAME_COPY[(lang === 'en' || lang === 'zh' ? lang : 'fr') as LangCode];
  const theme = THEMES[themeKey] || THEMES.white;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);

  const [phase, setPhase] = useState<GamePhase>('ready');
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => loadBestScore());
  const [wave, setWave] = useState(1);
  const [lives, setLives] = useState(3);
  const [hasShield, setHasShield] = useState(false);
  const [combo, setCombo] = useState(1);
  const [dashCharge, setDashCharge] = useState(1);
  const [isNewBest, setIsNewBest] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeKeyFlash, setActiveKeyFlash] = useState<{
    z: boolean;
    q: boolean;
    s: boolean;
    d: boolean;
    space: boolean;
  }>({ z: false, q: false, s: false, d: false, space: false });

  const phaseRef = useRef<GamePhase>('ready');
  const soundEnabledRef = useRef(true);
  const isLightRef = useRef(isLight);
  const accentRef = useRef(theme.dotColor || '#EF4444');
  const bestScoreRef = useRef(bestScore);

  phaseRef.current = phase;
  soundEnabledRef.current = soundEnabled;
  isLightRef.current = isLight;
  accentRef.current =
    themeKey === 'white'
      ? isLight
        ? '#0F172A'
        : '#38BDF8'
      : theme.dotColor || '#EF4444';
  bestScoreRef.current = bestScore;

  // Mutable simulation state (zero React re-renders per frame)
  const simRef = useRef({
    keys: new Set<string>(),
    touchDirs: { z: false, q: false, s: false, d: false },
    dashRequested: false,
    elapsed: 0,
    score: 0,
    wave: 1,
    lives: 3,
    shield: false,
    combo: 1,
    comboTimer: 0,
    dashCharge: 1, // 0..1
    dashTimer: 0,
    invulnTimer: 0,
    shakeTimer: 0,
    shakeIntensity: 0,
    orbSpawnTimer: 0.2,
    goldSpawnTimer: 9.0,
    hazardSpawnTimer: 1.0,
    wakeTimer: 0,
    robot: {
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      vx: 0,
      vy: 0,
      tilt: 0,
      pitch: 0,
      radius: 20,
      lookX: 1,
      lookY: 0,
    },
    orbs: [] as Orb[],
    hazards: [] as Hazard[],
    particles: [] as Particle[],
    texts: [] as FloatingText[],
    stars: Array.from({ length: 58 }, () => ({
      x: Math.random() * ARENA_W,
      y: Math.random() * ARENA_H,
      r: 0.7 + Math.random() * 1.6,
      alpha: 0.2 + Math.random() * 0.55,
      twinkle: Math.random() * Math.PI * 2,
    })),
    uiSyncAccum: 0,
  });

  function ensureAudio() {
    if (!soundEnabledRef.current) return null;
    if (!audioCtxRef.current && typeof window !== 'undefined') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AC) {
        audioCtxRef.current = new AC();
      }
    }
    if (audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }

  function spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number
  ) {
    const sim = simRef.current;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.45 + Math.random() * 0.85);
      sim.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 2.2 + Math.random() * 3.4,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.3,
        color,
      });
    }
  }

  function addFloatingText(x: number, y: number, text: string, color: string) {
    simRef.current.texts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0,
      maxLife: 0.9,
    });
  }

  function spawnOrb(kind: 'energy' | 'gold') {
    const sim = simRef.current;
    const pad = 44;
    let x = pad + Math.random() * (ARENA_W - pad * 2);
    let y = pad + Math.random() * (ARENA_H - pad * 2);
    // Avoid spawning right on top of the robot
    for (let attempt = 0; attempt < 8; attempt++) {
      const dx = x - sim.robot.x;
      const dy = y - sim.robot.y;
      if (Math.hypot(dx, dy) > 105) break;
      x = pad + Math.random() * (ARENA_W - pad * 2);
      y = pad + Math.random() * (ARENA_H - pad * 2);
    }
    sim.orbs.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 22,
      vy: (Math.random() - 0.5) * 22,
      radius: kind === 'gold' ? 14 : 11,
      kind,
      life: 0,
      maxLife: kind === 'gold' ? 10 : 16,
      phase: Math.random() * Math.PI * 2,
    });
  }

  function spawnHazard() {
    const sim = simRef.current;
    const side = Math.floor(Math.random() * 4);
    const pad = 34;
    let x = ARENA_W / 2;
    let y = ARENA_H / 2;
    if (side === 0) {
      x = pad + Math.random() * (ARENA_W - pad * 2);
      y = pad;
    } else if (side === 1) {
      x = ARENA_W - pad;
      y = pad + Math.random() * (ARENA_H - pad * 2);
    } else if (side === 2) {
      x = pad + Math.random() * (ARENA_W - pad * 2);
      y = ARENA_H - pad;
    } else {
      x = pad;
      y = pad + Math.random() * (ARENA_H - pad * 2);
    }

    const toRobotX = sim.robot.x - x;
    const toRobotY = sim.robot.y - y;
    const len = Math.max(1, Math.hypot(toRobotX, toRobotY));
    const waveSpeed = 105 + Math.min(185, (sim.wave - 1) * 20);
    const spread = (Math.random() - 0.5) * 0.45;
    const baseAngle = Math.atan2(toRobotY / len, toRobotX / len) + spread;
    const isDrone = sim.wave >= 2 && Math.random() < Math.min(0.55, 0.2 + sim.wave * 0.06);

    sim.hazards.push({
      x,
      y,
      vx: Math.cos(baseAngle) * waveSpeed * (isDrone ? 1.12 : 0.92),
      vy: Math.sin(baseAngle) * waveSpeed * (isDrone ? 1.12 : 0.92),
      radius: isDrone ? 15 : 17 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 2.2),
      spawnTimer: 0.72,
      kind: isDrone ? 'drone' : 'asteroid',
    });
  }

  function resetAndStart() {
    ensureAudio();
    const sim = simRef.current;
    sim.elapsed = 0;
    sim.score = 0;
    sim.wave = 1;
    sim.lives = 3;
    sim.shield = false;
    sim.combo = 1;
    sim.comboTimer = 0;
    sim.dashCharge = 1;
    sim.dashTimer = 0;
    sim.invulnTimer = 1.0;
    sim.shakeTimer = 0;
    sim.shakeIntensity = 0;
    sim.orbSpawnTimer = 0.2;
    sim.goldSpawnTimer = 8.5;
    sim.hazardSpawnTimer = 1.2;
    sim.dashRequested = false;
    sim.robot.x = ARENA_W / 2;
    sim.robot.y = ARENA_H / 2;
    sim.robot.vx = 0;
    sim.robot.vy = 0;
    sim.robot.tilt = 0;
    sim.robot.pitch = 0;
    sim.orbs = [];
    sim.hazards = [];
    sim.particles = [];
    sim.texts = [];

    spawnOrb('energy');
    spawnOrb('energy');
    spawnOrb('energy');

    setScore(0);
    setWave(1);
    setLives(3);
    setHasShield(false);
    setCombo(1);
    setDashCharge(1);
    setIsNewBest(false);
    setPhase('playing');
  }

  function togglePause() {
    setPhase((prev) => {
      if (prev === 'playing') return 'paused';
      if (prev === 'paused') return 'playing';
      return prev;
    });
  }

  function triggerTouchDir(dir: 'z' | 'q' | 's' | 'd', pressed: boolean) {
    simRef.current.touchDirs[dir] = pressed;
    setActiveKeyFlash((prev) =>
      prev[dir] === pressed ? prev : { ...prev, [dir]: pressed }
    );
  }

  function triggerDash() {
    if (phaseRef.current !== 'playing') return;
    ensureAudio();
    simRef.current.dashRequested = true;
    setActiveKeyFlash((prev) => ({ ...prev, space: true }));
    window.setTimeout(() => {
      setActiveKeyFlash((prev) => ({ ...prev, space: false }));
    }, 150);
  }

  // Capture-phase keyboard isolation while modal is open so Q,S,D,Z never move the 3D scene
  useEffect(() => {
    if (!isOpen) {
      simRef.current.keys.clear();
      simRef.current.touchDirs = { z: false, q: false, s: false, d: false };
      setActiveKeyFlash({ z: false, q: false, s: false, d: false, space: false });
      return;
    }

    const gameKeySet = new Set([
      'q',
      's',
      'd',
      'z',
      'w',
      'a',
      'arrowup',
      'arrowdown',
      'arrowleft',
      'arrowright',
      ' ',
      'space',
      'p',
      'escape',
    ]);

    const syncFlash = () => {
      const k = simRef.current.keys;
      const t = simRef.current.touchDirs;
      setActiveKeyFlash({
        z: k.has('z') || k.has('w') || k.has('arrowup') || t.z,
        q: k.has('q') || k.has('a') || k.has('arrowleft') || t.q,
        s: k.has('s') || k.has('arrowdown') || t.s,
        d: k.has('d') || k.has('arrowright') || t.d,
        space: k.has(' ') || k.has('space'),
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const lower = e.key.toLowerCase();
      if (!gameKeySet.has(lower)) return;
      e.preventDefault();
      e.stopPropagation();

      if (lower === 'escape') {
        onClose();
        return;
      }

      if (lower === 'p') {
        if (!e.repeat) togglePause();
        return;
      }

      if (lower === ' ' || lower === 'space') {
        if (!e.repeat) {
          if (phaseRef.current === 'ready' || phaseRef.current === 'gameover') {
            resetAndStart();
            return;
          }
          if (phaseRef.current === 'playing') {
            ensureAudio();
            simRef.current.dashRequested = true;
          }
        }
      }

      simRef.current.keys.add(lower);
      syncFlash();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const lower = e.key.toLowerCase();
      if (!gameKeySet.has(lower)) return;
      e.preventDefault();
      e.stopPropagation();
      simRef.current.keys.delete(lower);
      syncFlash();
    };

    const onBlur = () => {
      simRef.current.keys.clear();
      simRef.current.touchDirs = { z: false, q: false, s: false, d: false };
      syncFlash();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Main 60fps simulation & rendering loop
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = ARENA_W * dpr;
    canvas.height = ARENA_H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let lastTime = performance.now();

    const drawRobot = (
      c: CanvasRenderingContext2D,
      rx: number,
      ry: number,
      tilt: number,
      pitch: number,
      lookX: number,
      lookY: number,
      elapsed: number,
      accent: string,
      shieldActive: boolean,
      dashActive: boolean,
      invuln: boolean,
      comboCount: number,
      comboRatio: number
    ) => {
      c.save();
      c.translate(rx, ry);

      // Blink softly when invulnerable after taking damage
      if (invuln && !dashActive && Math.floor(elapsed * 14) % 2 === 0) {
        c.globalAlpha = 0.45;
      }

      // Combo decay ring around robot
      if (comboCount > 1 && comboRatio > 0) {
        c.save();
        c.strokeStyle = '#F59E0B';
        c.lineWidth = 2.5;
        c.beginPath();
        c.arc(0, 0, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * comboRatio);
        c.stroke();
        c.restore();
      }

      // Energy shield bubble
      if (shieldActive) {
        const pulse = 1 + Math.sin(elapsed * 6) * 0.04;
        c.save();
        c.strokeStyle = '#F59E0B';
        c.fillStyle = 'rgba(245, 158, 11, 0.12)';
        c.lineWidth = 2.2;
        c.beginPath();
        c.arc(0, 0, 31 * pulse, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.restore();
      }

      // Dash halo
      if (dashActive) {
        const g = c.createRadialGradient(0, 0, 4, 0, 0, 44);
        g.addColorStop(0, 'rgba(255,255,255,0.65)');
        g.addColorStop(0.5, accent + '66');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, 44, 0, Math.PI * 2);
        c.fill();
      }

      c.rotate(tilt);
      c.translate(0, Math.sin(elapsed * 4) * 1.8 + pitch * 3);

      // Dual ion thruster flames at bottom
      const flameBoost = dashActive ? 1.85 : 1.0 + Math.abs(tilt) * 0.9;
      [-9, 9].forEach((tx, idx) => {
        const flH = (10 + Math.sin(elapsed * 28 + idx) * 3.5) * flameBoost;
        const grad = c.createLinearGradient(tx, 14, tx, 14 + flH);
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.45, accent);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = grad;
        c.beginPath();
        c.moveTo(tx - 4.2, 14);
        c.lineTo(tx, 14 + flH);
        c.lineTo(tx + 4.2, 14);
        c.closePath();
        c.fill();
      });

      // Floating shoulder pauldrons
      const pBob = Math.sin(elapsed * 5) * 1.2;
      [-1, 1].forEach((side) => {
        c.fillStyle = '#181C28';
        c.strokeStyle = '#D4D4D8';
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(side * 13, -6 + pBob);
        c.lineTo(side * 24, -1 + pBob);
        c.lineTo(side * 22, 8 + pBob);
        c.lineTo(side * 13, 5 + pBob);
        c.closePath();
        c.fill();
        c.stroke();
      });

      // Obsidian armored torso + titanium collar
      c.fillStyle = '#0B0E17';
      c.strokeStyle = '#A1A1AA';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(-12, -4);
      c.lineTo(12, -4);
      c.lineTo(14, 11);
      c.lineTo(6, 16);
      c.lineTo(-6, 16);
      c.lineTo(-14, 11);
      c.closePath();
      c.fill();
      c.stroke();

      // Chest gyroscopic energy core
      c.save();
      c.translate(0, 6);
      c.strokeStyle = accent;
      c.lineWidth = 1.4;
      c.beginPath();
      c.ellipse(0, 0, 7.5, 4, elapsed * 2.5, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(0, 0, 3.2, 0, Math.PI * 2);
      c.fill();
      c.restore();

      // Aerodynamic head + swept sensor fins
      [-1, 1].forEach((side) => {
        c.fillStyle = '#121622';
        c.strokeStyle = accent;
        c.lineWidth = 1.1;
        c.beginPath();
        c.moveTo(side * 11, -13);
        c.lineTo(side * 19, -24);
        c.lineTo(side * 13, -19);
        c.closePath();
        c.fill();
        c.stroke();
      });

      // Head cranium
      c.fillStyle = '#0D111A';
      c.strokeStyle = '#E4E4E7';
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(0, -13, 13.5, 10.5, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      // Panoramic dark glass visor
      c.fillStyle = '#05070C';
      c.strokeStyle = accent;
      c.lineWidth = 1.2;
      c.beginPath();
      c.roundRect(-10.5, -18.5, 21, 9.5, 4.5);
      c.fill();
      c.stroke();

      // Expressive glowing optic eye tracking nearest orb
      const eyeX = Math.max(-5, Math.min(5, lookX * 5.2));
      const eyeY = Math.max(-2, Math.min(2, lookY * 2.1));
      c.fillStyle = accent;
      c.beginPath();
      c.arc(eyeX, -13.7 + eyeY, 3.8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(eyeX, -13.7 + eyeY, 1.8, 0, Math.PI * 2);
      c.fill();

      c.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const sim = simRef.current;
      const light = isLightRef.current;
      const accent = accentRef.current;
      const activePhase = phaseRef.current;

      sim.elapsed += dt;

      if (activePhase === 'playing') {
        // Movement input (AZERTY Q,S,D,Z + Arrows/WASD fallback + touch)
        const k = sim.keys;
        const td = sim.touchDirs;
        let ix = 0;
        let iy = 0;
        if (k.has('q') || k.has('a') || k.has('arrowleft') || td.q) ix -= 1;
        if (k.has('d') || k.has('arrowright') || td.d) ix += 1;
        if (k.has('z') || k.has('w') || k.has('arrowup') || td.z) iy -= 1;
        if (k.has('s') || k.has('arrowdown') || td.s) iy += 1;
        const ilen = Math.hypot(ix, iy);
        if (ilen > 0) {
          ix /= ilen;
          iy /= ilen;
        }

        // Dash trigger
        if (sim.dashRequested) {
          sim.dashRequested = false;
          if (sim.dashCharge >= 1) {
            sim.dashCharge = 0;
            sim.dashTimer = 0.22;
            const dashDirX = ilen > 0 ? ix : sim.robot.lookX;
            const dashDirY = ilen > 0 ? iy : sim.robot.lookY;
            const dLen = Math.max(0.001, Math.hypot(dashDirX, dashDirY));
            sim.robot.vx = (dashDirX / dLen) * 690;
            sim.robot.vy = (dashDirY / dLen) * 690;
            spawnBurst(sim.robot.x, sim.robot.y, accent, 14, 175);
            playSynthTone(ensureAudio(), 260, 0.2, 'sawtooth', 0.08, 620);
          }
        } else {
          sim.dashCharge = Math.min(1, sim.dashCharge + dt * 0.42);
        }

        if (sim.dashTimer > 0) {
          sim.dashTimer = Math.max(0, sim.dashTimer - dt);
        } else {
          const accel = 1850;
          const maxSpd = 345;
          sim.robot.vx += ix * accel * dt;
          sim.robot.vy += iy * accel * dt;
          const damp = Math.exp(-7.4 * dt);
          sim.robot.vx *= damp;
          sim.robot.vy *= damp;
          const spd = Math.hypot(sim.robot.vx, sim.robot.vy);
          if (spd > maxSpd) {
            sim.robot.vx = (sim.robot.vx / spd) * maxSpd;
            sim.robot.vy = (sim.robot.vy / spd) * maxSpd;
          }
        }

        sim.robot.x += sim.robot.vx * dt;
        sim.robot.y += sim.robot.vy * dt;

        // Soft arena walls
        const margin = 28;
        if (sim.robot.x < margin) {
          sim.robot.x = margin;
          sim.robot.vx = Math.max(0, sim.robot.vx * -0.35);
        } else if (sim.robot.x > ARENA_W - margin) {
          sim.robot.x = ARENA_W - margin;
          sim.robot.vx = Math.min(0, sim.robot.vx * -0.35);
        }
        if (sim.robot.y < margin + 4) {
          sim.robot.y = margin + 4;
          sim.robot.vy = Math.max(0, sim.robot.vy * -0.35);
        } else if (sim.robot.y > ARENA_H - margin) {
          sim.robot.y = ARENA_H - margin;
          sim.robot.vy = Math.min(0, sim.robot.vy * -0.35);
        }

        // Smooth banking tilt & pitch from velocity
        const targetTilt = Math.max(-0.34, Math.min(0.34, sim.robot.vx / 620));
        const targetPitch = Math.max(-0.35, Math.min(0.35, sim.robot.vy / 680));
        sim.robot.tilt += (targetTilt - sim.robot.tilt) * Math.min(1, dt * 11);
        sim.robot.pitch += (targetPitch - sim.robot.pitch) * Math.min(1, dt * 11);

        // Wake particles from ion thrusters
        sim.wakeTimer += dt * (sim.dashTimer > 0 ? 55 : 22);
        while (sim.wakeTimer >= 1) {
          sim.wakeTimer -= 1;
          sim.particles.push({
            x: sim.robot.x + (Math.random() - 0.5) * 14,
            y: sim.robot.y + 18,
            vx: -sim.robot.vx * 0.14 + (Math.random() - 0.5) * 28,
            vy: 30 + Math.random() * 40,
            size: sim.dashTimer > 0 ? 4.2 : 2.6,
            life: 0,
            maxLife: sim.dashTimer > 0 ? 0.38 : 0.28,
            color: accent,
          });
        }

        // Timers
        if (sim.invulnTimer > 0) sim.invulnTimer = Math.max(0, sim.invulnTimer - dt);
        if (sim.shakeTimer > 0) sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
        if (sim.comboTimer > 0) {
          sim.comboTimer = Math.max(0, sim.comboTimer - dt);
          if (sim.comboTimer === 0) sim.combo = 1;
        }

        // Spawning orbs
        sim.orbSpawnTimer -= dt;
        if (sim.orbSpawnTimer <= 0 && sim.orbs.length < 5) {
          spawnOrb('energy');
          sim.orbSpawnTimer = Math.max(1.2, 2.3 - sim.wave * 0.1);
        }
        sim.goldSpawnTimer -= dt;
        if (sim.goldSpawnTimer <= 0) {
          spawnOrb('gold');
          sim.goldSpawnTimer = 11 + Math.random() * 5;
        }

        // Spawning hazards
        sim.hazardSpawnTimer -= dt;
        const maxHazards = Math.min(11, 3 + sim.wave);
        if (sim.hazardSpawnTimer <= 0 && sim.hazards.length < maxHazards) {
          spawnHazard();
          sim.hazardSpawnTimer = Math.max(0.7, 2.0 - sim.wave * 0.14);
        }

        // Update orbs & track nearest for optic eye
        let nearestDist = Infinity;
        for (let i = sim.orbs.length - 1; i >= 0; i--) {
          const orb = sim.orbs[i];
          orb.life += dt;
          orb.x += orb.vx * dt;
          orb.y += orb.vy * dt;
          if (orb.x < 30 || orb.x > ARENA_W - 30) orb.vx *= -1;
          if (orb.y < 30 || orb.y > ARENA_H - 30) orb.vy *= -1;

          const dx = orb.x - sim.robot.x;
          const dy = orb.y - sim.robot.y;
          const dist = Math.hypot(dx, dy);
          if (dist < nearestDist) {
            nearestDist = dist;
            sim.robot.lookX = dx / Math.max(1, dist);
            sim.robot.lookY = dy / Math.max(1, dist);
          }

          // Collect check
          if (dist < sim.robot.radius + orb.radius + 7) {
            const isGold = orb.kind === 'gold';
            const pts = (isGold ? 3 : 1) * sim.combo;
            sim.score += pts;
            sim.combo = Math.min(5, sim.combo + 1);
            sim.comboTimer = 3.2;

            const nextWave = Math.floor(sim.score / 18) + 1;
            if (nextWave > sim.wave) sim.wave = nextWave;

            if (isGold) {
              sim.shield = true;
              sim.dashCharge = 1;
              spawnBurst(orb.x, orb.y, '#F59E0B', 18, 185);
              addFloatingText(orb.x, orb.y - 10, `+${pts} · ${copy.shieldPop}`, '#F59E0B');
              playSynthTone(ensureAudio(), 520, 0.22, 'triangle', 0.11, 980);
            } else {
              spawnBurst(orb.x, orb.y, '#10B981', 12, 130);
              addFloatingText(orb.x, orb.y - 8, `+${pts}`, '#10B981');
              playSynthTone(
                ensureAudio(),
                420 + sim.combo * 70,
                0.12,
                'sine',
                0.08,
                640 + sim.combo * 75
              );
            }

            if (sim.score > bestScoreRef.current) {
              bestScoreRef.current = sim.score;
              saveBestScore(sim.score);
              setBestScore(sim.score);
              setIsNewBest(true);
            }

            sim.orbs.splice(i, 1);
            continue;
          }

          if (orb.life >= orb.maxLife) {
            sim.orbs.splice(i, 1);
          }
        }

        // Update hazards & collisions
        for (let i = sim.hazards.length - 1; i >= 0; i--) {
          const hz = sim.hazards[i];
          hz.rot += hz.rotSpeed * dt;
          if (hz.spawnTimer > 0) {
            hz.spawnTimer = Math.max(0, hz.spawnTimer - dt);
            continue;
          }

          // Subtle homing drift on drones
          if (hz.kind === 'drone') {
            const dx = sim.robot.x - hz.x;
            const dy = sim.robot.y - hz.y;
            const d = Math.max(1, Math.hypot(dx, dy));
            hz.vx += (dx / d) * 38 * dt;
            hz.vy += (dy / d) * 38 * dt;
            const cur = Math.hypot(hz.vx, hz.vy);
            const cap = 160 + sim.wave * 15;
            if (cur > cap) {
              hz.vx = (hz.vx / cur) * cap;
              hz.vy = (hz.vy / cur) * cap;
            }
          }

          hz.x += hz.vx * dt;
          hz.y += hz.vy * dt;

          // Remove when far outside arena
          if (
            hz.x < -70 ||
            hz.x > ARENA_W + 70 ||
            hz.y < -70 ||
            hz.y > ARENA_H + 70
          ) {
            sim.hazards.splice(i, 1);
            continue;
          }

          // Collision with robot
          const hitDist = Math.hypot(hz.x - sim.robot.x, hz.y - sim.robot.y);
          if (hitDist < sim.robot.radius + hz.radius - 4) {
            if (sim.dashTimer > 0) {
              // Turbo dash shatters hazards for +1 bonus!
              sim.score += 1;
              spawnBurst(hz.x, hz.y, '#EF4444', 14, 175);
              addFloatingText(hz.x, hz.y - 6, '+1', '#F59E0B');
              playSynthTone(ensureAudio(), 300, 0.14, 'square', 0.06, 120);
              sim.hazards.splice(i, 1);
              continue;
            }
            if (sim.invulnTimer <= 0) {
              sim.hazards.splice(i, 1);
              if (sim.shield) {
                sim.shield = false;
                sim.invulnTimer = 1.1;
                sim.shakeTimer = 0.24;
                sim.shakeIntensity = 6;
                spawnBurst(sim.robot.x, sim.robot.y, '#F59E0B', 20, 195);
                addFloatingText(sim.robot.x, sim.robot.y - 16, copy.shieldPop, '#F59E0B');
                playSynthTone(ensureAudio(), 220, 0.26, 'triangle', 0.11, 90);
              } else {
                sim.lives = Math.max(0, sim.lives - 1);
                sim.combo = 1;
                sim.comboTimer = 0;
                sim.invulnTimer = 1.5;
                sim.shakeTimer = 0.34;
                sim.shakeIntensity = 10;
                spawnBurst(sim.robot.x, sim.robot.y, '#EF4444', 22, 220);
                addFloatingText(sim.robot.x, sim.robot.y - 16, copy.hitPop, '#EF4444');
                playSynthTone(ensureAudio(), 165, 0.34, 'sawtooth', 0.12, 55);

                if (sim.lives <= 0) {
                  setLives(0);
                  setScore(sim.score);
                  setWave(sim.wave);
                  setHasShield(false);
                  setCombo(1);
                  setPhase('gameover');
                }
              }
            }
          }
        }

        // Sync light HUD snapshots ~12x/sec
        sim.uiSyncAccum += dt;
        if (sim.uiSyncAccum >= 0.08) {
          sim.uiSyncAccum = 0;
          setScore(sim.score);
          setWave(sim.wave);
          setLives(sim.lives);
          setHasShield(sim.shield);
          setCombo(sim.combo);
          setDashCharge(sim.dashCharge);
        }
      } else if (activePhase === 'ready') {
        // Gentle idle showcase hover
        sim.robot.x = ARENA_W / 2 + Math.sin(sim.elapsed * 0.9) * 58;
        sim.robot.y = ARENA_H / 2 + Math.cos(sim.elapsed * 1.4) * 20;
        sim.robot.tilt = Math.cos(sim.elapsed * 0.9) * 0.14;
        sim.robot.pitch = -Math.sin(sim.elapsed * 1.4) * 0.08;
        sim.robot.lookX = Math.cos(sim.elapsed * 0.8);
        sim.robot.lookY = Math.sin(sim.elapsed * 0.8) * 0.4;
      }

      // Particles & floating texts update even during brief pause transition/gameover
      if (activePhase !== 'paused') {
        for (let i = sim.particles.length - 1; i >= 0; i--) {
          const p = sim.particles[i];
          p.life += dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.96;
          p.vy *= 0.96;
          if (p.life >= p.maxLife) sim.particles.splice(i, 1);
        }
        for (let i = sim.texts.length - 1; i >= 0; i--) {
          const ft = sim.texts[i];
          ft.life += dt;
          ft.y += ft.vy * dt;
          if (ft.life >= ft.maxLife) sim.texts.splice(i, 1);
        }
      }

      // --- RENDER ARENA ---
      ctx.save();
      if (sim.shakeTimer > 0) {
        const s = sim.shakeIntensity * (sim.shakeTimer / 0.34);
        ctx.translate((Math.random() - 0.5) * s * 2, (Math.random() - 0.5) * s * 2);
      }

      // Background
      if (light) {
        const bg = ctx.createLinearGradient(0, 0, 0, ARENA_H);
        bg.addColorStop(0, '#F1F5F9');
        bg.addColorStop(1, '#E2E8F0');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      } else {
        const bg = ctx.createRadialGradient(
          ARENA_W / 2,
          ARENA_H / 2,
          40,
          ARENA_W / 2,
          ARENA_H / 2,
          ARENA_W * 0.65
        );
        bg.addColorStop(0, '#111626');
        bg.addColorStop(1, '#07090F');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, ARENA_W, ARENA_H);
      }

      // Subtle orbital grid
      ctx.strokeStyle = light
        ? 'rgba(15, 23, 42, 0.06)'
        : 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      for (let gx = 40; gx < ARENA_W; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ARENA_H);
        ctx.stroke();
      }
      for (let gy = 40; gy < ARENA_H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(ARENA_W, gy);
        ctx.stroke();
      }

      // Soft decorative orbit rings
      ctx.strokeStyle = light
        ? 'rgba(15, 23, 42, 0.07)'
        : 'rgba(255, 255, 255, 0.055)';
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 130, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 240, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Twinkling stars
      sim.stars.forEach((st) => {
        const a = st.alpha * (0.65 + 0.35 * Math.sin(sim.elapsed * 2.2 + st.twinkle));
        ctx.fillStyle = light
          ? `rgba(15, 23, 42, ${a * 0.22})`
          : `rgba(226, 232, 240, ${a})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Draw orbs
      sim.orbs.forEach((orb) => {
        const pulse = 1 + Math.sin(sim.elapsed * 6 + orb.phase) * 0.14;
        const fadeOut = orb.maxLife - orb.life < 2 ? 0.5 + 0.5 * Math.sin(sim.elapsed * 18) : 1;
        const mainColor = orb.kind === 'gold' ? '#F59E0B' : '#10B981';

        ctx.save();
        ctx.globalAlpha = fadeOut;
        ctx.translate(orb.x, orb.y);
        const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, orb.radius * 2.2 * pulse);
        halo.addColorStop(0, mainColor + '88');
        halo.addColorStop(1, mainColor + '00');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, orb.radius * 2.2 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = mainColor;
        ctx.beginPath();
        ctx.arc(0, 0, orb.radius * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-orb.radius * 0.22, -orb.radius * 0.22, orb.radius * 0.38, 0, Math.PI * 2);
        ctx.fill();

        if (orb.kind === 'gold') {
          ctx.strokeStyle = '#FEF3C7';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, orb.radius * 1.45, sim.elapsed * 2, sim.elapsed * 2 + Math.PI * 1.3);
          ctx.stroke();
        }
        ctx.restore();
      });

      // Draw hazards (with clear spawn telegraph)
      sim.hazards.forEach((hz) => {
        ctx.save();
        ctx.translate(hz.x, hz.y);
        if (hz.spawnTimer > 0) {
          const p = 1 - hz.spawnTimer / 0.72;
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, hz.radius * (1.85 - p * 0.85), 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = `rgba(239, 68, 68, ${0.15 + p * 0.25})`;
          ctx.beginPath();
          ctx.arc(0, 0, hz.radius * 0.65, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          return;
        }

        ctx.rotate(hz.rot);
        if (hz.kind === 'drone') {
          ctx.fillStyle = '#7F1D1D';
          ctx.strokeStyle = '#F87171';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, -hz.radius);
          ctx.lineTo(hz.radius * 0.9, 0);
          ctx.lineTo(0, hz.radius);
          ctx.lineTo(-hz.radius * 0.9, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(0, 0, 5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = light ? '#475569' : '#334155';
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          const sides = 7;
          for (let s = 0; s < sides; s++) {
            const a = (Math.PI * 2 * s) / sides;
            const r = hz.radius * (s % 2 === 0 ? 1 : 0.78);
            const px = Math.cos(a) * r;
            const py = Math.sin(a) * r;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      });

      // Draw particles
      sim.particles.forEach((p) => {
        const a = Math.max(0, 1 - p.life / p.maxLife);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // Draw Maestro Robot
      drawRobot(
        ctx,
        sim.robot.x,
        sim.robot.y,
        sim.robot.tilt,
        sim.robot.pitch,
        sim.robot.lookX,
        sim.robot.lookY,
        sim.elapsed,
        accent,
        sim.shield,
        sim.dashTimer > 0,
        sim.invulnTimer > 0,
        sim.combo,
        sim.comboTimer / 3.2
      );

      // Draw floating score/status pops
      sim.texts.forEach((ft) => {
        const a = Math.max(0, 1 - ft.life / ft.maxLife);
        ctx.globalAlpha = a;
        ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      });
      ctx.globalAlpha = 1;

      ctx.restore();

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const keyCapClass = (pressed: boolean) =>
    `w-9 h-9 rounded-lg border font-mono-tabular text-xs font-bold flex items-center justify-center transition-all select-none cursor-pointer ${
      pressed
        ? isLight
          ? 'bg-slate-900 text-[#F8FAFC] border-slate-900 scale-95 shadow-inner'
          : 'bg-white text-[#0A0C12] border-white scale-95 shadow-inner'
        : isLight
          ? 'bg-white text-slate-800 border-slate-300 shadow-sm hover:bg-slate-100'
          : 'bg-[#121621] text-slate-100 border-white/15 hover:bg-white/10'
    }`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      data-robot-game-modal="true"
      className={`fixed inset-0 z-70 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 ${
        isLight ? 'bg-slate-200/75' : 'bg-[#05070C]/80'
      }`}
    >
      <div
        className={`w-full max-w-[920px] rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-24px)] ${
          isLight
            ? 'bg-white border-slate-300 text-slate-900'
            : 'bg-[#0F131C] border-white/12 text-slate-100'
        }`}
      >
        {/* Top Bar */}
        <div
          className={`px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0 ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-[#0A0C12]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0 ${
                isLight
                  ? 'bg-white border-slate-300 text-slate-900'
                  : 'bg-white/[0.06] border-white/15 text-white'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold leading-tight truncate">
                {copy.title}
              </div>
              <div
                className={`text-[11px] truncate ${
                  isLight ? 'text-slate-600' : 'text-slate-400'
                }`}
              >
                {copy.subtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {phase === 'playing' || phase === 'paused' ? (
              <button
                type="button"
                onClick={togglePause}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                  isLight
                    ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                    : 'border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/[0.12]'
                }`}
              >
                {phase === 'paused' ? (
                  <Play className="w-3.5 h-3.5" />
                ) : (
                  <Pause className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {phase === 'paused' ? copy.resumeBtn : copy.pauseBtn}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? copy.mute : copy.unmute}
              aria-label={soundEnabled ? copy.mute : copy.unmute}
              className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={copy.closeBtn}
              className={`p-2 rounded-lg border cursor-pointer transition-colors ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean Typographic HUD */}
        <div
          className={`px-4 py-2 border-b flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 ${
            isLight
              ? 'border-slate-200 bg-white text-slate-700'
              : 'border-white/10 bg-[#0D111A] text-slate-300'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-tabular tabular-nums">
            <span>
              <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>
                {copy.score}:{' '}
              </span>
              <strong className={isLight ? 'text-slate-900' : 'text-white'}>
                {score}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>
                {copy.best}:{' '}
              </span>
              <strong className={isLight ? 'text-slate-900' : 'text-white'}>
                {bestScore}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>
                {copy.wave}:{' '}
              </span>
              <strong className={isLight ? 'text-slate-900' : 'text-white'}>
                {wave}
              </strong>
            </span>
            {combo > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">
                  {copy.combo} x{combo}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-4">
            {/* Dash charge bar */}
            <div className="flex items-center gap-1.5">
              <Zap
                className={`w-3.5 h-3.5 ${
                  dashCharge >= 1
                    ? isLight
                      ? 'text-sky-700'
                      : 'text-sky-300'
                    : isLight
                      ? 'text-slate-400'
                      : 'text-slate-500'
                }`}
              />
              <div
                className={`w-16 h-1.5 rounded-full overflow-hidden ${
                  isLight ? 'bg-slate-200' : 'bg-white/10'
                }`}
              >
                <div
                  className={`h-full transition-all duration-75 ${
                    dashCharge >= 1 ? 'bg-sky-500' : 'bg-slate-400'
                  }`}
                  style={{ width: `${Math.round(dashCharge * 100)}%` }}
                />
              </div>
            </div>

            {/* Lives & Shield */}
            <div className="flex items-center gap-1" aria-label={copy.lives}>
              {hasShield && <Shield className="w-3.5 h-3.5 text-amber-500 mr-1" />}
              {[0, 1, 2].map((i) => (
                <Heart
                  key={i}
                  className={`w-3.5 h-3.5 transition-opacity ${
                    i < lives
                      ? 'text-red-500 fill-red-500'
                      : isLight
                        ? 'text-slate-300'
                        : 'text-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Game Canvas Area */}
        <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black/5">
          <canvas
            ref={canvasRef}
            className="w-full h-auto max-h-[58vh] block aspect-[860/500] touch-none"
          />

          {/* Ready / Paused / Game Over Overlay */}
          {phase !== 'playing' && (
            <div
              className={`absolute inset-0 flex items-center justify-center p-5 backdrop-blur-[3px] ${
                isLight ? 'bg-white/75' : 'bg-[#07090F]/68'
              }`}
            >
              <div
                className={`max-w-md w-full rounded-2xl border p-6 text-center space-y-4 shadow-xl ${
                  isLight
                    ? 'bg-white border-slate-300 text-slate-900'
                    : 'bg-[#0F131C]/95 border-white/15 text-slate-100'
                }`}
              >
                <div className="space-y-1.5">
                  <h2 className="text-xl font-bold tracking-tight">
                    {phase === 'ready'
                      ? copy.title
                      : phase === 'paused'
                        ? copy.pausedTitle
                        : copy.gameOverTitle}
                  </h2>
                  {phase === 'ready' && (
                    <p
                      className={`text-xs leading-relaxed ${
                        isLight ? 'text-slate-600' : 'text-slate-300'
                      }`}
                    >
                      {copy.readyDesc}
                    </p>
                  )}
                  {phase === 'gameover' && (
                    <div className="space-y-1 pt-1">
                      <div className="text-3xl font-bold font-mono-tabular tabular-nums">
                        {score}
                      </div>
                      <div
                        className={`text-xs font-mono-tabular ${
                          isNewBest
                            ? 'text-amber-600 font-semibold'
                            : isLight
                              ? 'text-slate-600'
                              : 'text-slate-400'
                        }`}
                      >
                        {isNewBest ? `${copy.newBest} · ` : ''}
                        {copy.best}: {bestScore}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {phase === 'paused' ? (
                    <button
                      type="button"
                      onClick={togglePause}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
                        isLight
                          ? 'bg-slate-900 text-[#F8FAFC] hover:bg-slate-800'
                          : 'bg-white text-[#0A0C12] hover:bg-slate-200'
                      }`}
                    >
                      <Play className="w-4 h-4" />
                      <span>{copy.resumeBtn}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={resetAndStart}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
                        isLight
                          ? 'bg-slate-900 text-[#F8FAFC] hover:bg-slate-800'
                          : 'bg-white text-[#0A0C12] hover:bg-slate-200'
                      }`}
                    >
                      {phase === 'gameover' ? (
                        <RotateCcw className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>
                        {phase === 'gameover' ? copy.restartBtn : copy.startBtn}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Interactive AZERTY Key Pad (Z / Q / S / D + Espace Turbo) */}
        <div
          className={`px-4 py-3 border-t flex flex-wrap items-center justify-between gap-4 shrink-0 ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-[#0A0C12]'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                aria-label={copy.up}
                onPointerDown={() => triggerTouchDir('z', true)}
                onPointerUp={() => triggerTouchDir('z', false)}
                onPointerLeave={() => triggerTouchDir('z', false)}
                onPointerCancel={() => triggerTouchDir('z', false)}
                className={keyCapClass(activeKeyFlash.z)}
              >
                Z
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={copy.left}
                  onPointerDown={() => triggerTouchDir('q', true)}
                  onPointerUp={() => triggerTouchDir('q', false)}
                  onPointerLeave={() => triggerTouchDir('q', false)}
                  onPointerCancel={() => triggerTouchDir('q', false)}
                  className={keyCapClass(activeKeyFlash.q)}
                >
                  Q
                </button>
                <button
                  type="button"
                  aria-label={copy.down}
                  onPointerDown={() => triggerTouchDir('s', true)}
                  onPointerUp={() => triggerTouchDir('s', false)}
                  onPointerLeave={() => triggerTouchDir('s', false)}
                  onPointerCancel={() => triggerTouchDir('s', false)}
                  className={keyCapClass(activeKeyFlash.s)}
                >
                  S
                </button>
                <button
                  type="button"
                  aria-label={copy.right}
                  onPointerDown={() => triggerTouchDir('d', true)}
                  onPointerUp={() => triggerTouchDir('d', false)}
                  onPointerLeave={() => triggerTouchDir('d', false)}
                  onPointerCancel={() => triggerTouchDir('d', false)}
                  className={keyCapClass(activeKeyFlash.d)}
                >
                  D
                </button>
              </div>
            </div>

            <div
              className={`hidden sm:block text-[11px] leading-snug ${
                isLight ? 'text-slate-600' : 'text-slate-400'
              }`}
            >
              <div className="font-semibold">{copy.controlsTitle}</div>
              <div>
                Z {copy.up} · Q {copy.left} · S {copy.down} · D {copy.right}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={triggerDash}
            disabled={dashCharge < 1 || phase !== 'playing'}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-semibold font-mono-tabular transition-all cursor-pointer disabled:cursor-not-allowed ${
              activeKeyFlash.space || (dashCharge >= 1 && phase === 'playing')
                ? isLight
                  ? 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100'
                  : 'border-sky-400/50 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                : isLight
                  ? 'border-slate-200 bg-slate-100 text-slate-500'
                  : 'border-white/10 bg-white/[0.04] text-slate-500'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{copy.dashKey}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
