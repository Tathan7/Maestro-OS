import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  LangCode,
  ProjectData,
  SelectionState,
  SpatialEdgeKind,
  SubSphere,
  ViewMode,
} from '../types/maestro';
import { translateKey } from '../i18n/translations';
import { THEMES, type AppThemeKey, type AppearanceMode, type SurfaceMode } from '../utils/themes';
import { createMaestroRobot } from '../utils/robotBuilder';
import {
  computePoleProgressRatio,
  computeSubSphereCompletion,
  resolveSubPath,
} from '../utils/spatialGraph';
import { getLocalizedNodeTitle } from '../utils/nodeLocalization';
import {
  MaestroThemeDayIcon,
  MaestroThemeNightIcon,
  MaestroThemeSunsetIcon,
} from './MaestroIcons';

interface Universe3DProps {
  projectData: ProjectData;
  selection: SelectionState;
  viewMode: ViewMode;
  lang: LangCode;
  themeKey: AppThemeKey;
  appearanceMode?: AppearanceMode;
  appearancePreference?: 'auto' | AppearanceMode;
  surfaceMode?: SurfaceMode;
  povEnabled: boolean;
  effectsEnabled?: boolean;
  isAiActive?: boolean;
  isWorkspaceOpen: boolean;
  scanPulseSignal: { colorHex: number; id: number } | null;
  centerSignal?: number;
  galaxyFitSignal?: number;
  onSelect: (
    type: SelectionState['type'],
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
  onSphereOpen: (
    type: SelectionState['type'],
    poleIdx: number,
    subIdx: number,
    subPath?: number[]
  ) => void;
  onToggleAppearance?: () => void;
  inspectorReservePx?: number;
}

interface LabelEntry {
  el: HTMLButtonElement;
  obj: THREE.Object3D;
  offsetY: number;
  nodeKey: string;
  isControl?: boolean;
  depth?: number;
  poleIdx?: number;
  cachedW?: number;
  cachedH?: number;
  lastOpacity?: string;
  lastPe?: string;
  lastX?: number;
  lastY?: number;
}

interface SubMeshEntry {
  orbGroup: THREE.Group;
  shaderMat: THREE.ShaderMaterial;
  glowSprite: THREE.Sprite;
  miniRingMat: THREE.MeshBasicMaterial | null;
  connectorMat: THREE.LineBasicMaterial;
  connectorAttr: THREE.BufferAttribute;
  baseRadius: number;
  baseAngle: number;
  orbitR: number;
  orbitSpeed: number;
  doneRatio: number;
  pathKey: string;
  subPath: number[];
  depth: number;
  subIdx: number;
}

interface PoleGroupEntry {
  poleIdx: number;
  group: THREE.Group;
  highway: THREE.Group;
  highwayLineMat: THREE.LineBasicMaterial;
  highwayLineAttr: THREE.BufferAttribute;
  highwayPointsMat: THREE.PointsMaterial;
  highwayPointsAttr: THREE.BufferAttribute;
  highwayMeta: Float32Array;
  poleOrbGroup: THREE.Group;
  planetaryRings: THREE.Group;
  ringMats: THREE.MeshBasicMaterial[];
  ringPointsMat: THREE.PointsMaterial;
  isNeutralThemeBound: boolean;
  orbShaderMat: THREE.ShaderMaterial;
  orbGlowSprite: THREE.Sprite;
  baseRadius: number;
  accentRingMat: THREE.MeshBasicMaterial | null;
  labelEl: HTMLButtonElement | null;
  isAdaptiveProject: boolean;
  doneRatio: number;
  useSpiral: boolean;
  baseAngle: number;
  orbitRX: number;
  orbitRZ: number;
  orbitRY: number;
  orbitSpeed: number;
  subMeshes: SubMeshEntry[];
}

interface EdgeVisualEntry {
  fromId: string;
  toId: string;
  kind: SpatialEdgeKind;
  edgeIdx: number;
  line: THREE.Line;
  lineMat: THREE.LineBasicMaterial;
  lineAttr: THREE.BufferAttribute;
  pulses: THREE.Points;
  pulseMat: THREE.PointsMaterial;
  pulseAttr: THREE.BufferAttribute;
  speed: number;
}

interface DiveState {
  active: boolean;
  elapsed: number;
  duration: number;
  type: SelectionState['type'];
  poleIdx: number;
  subIdx: number;
  subPath: number[];
  triggeredDone: boolean;
}

interface CameraGlideState {
  active: boolean;
  elapsed: number;
  duration: number;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  startLook: THREE.Vector3;
  targetLook: THREE.Vector3;
  startFov: number;
  targetFov: number;
}

const EDGE_SEGMENTS = 28;
const EDGE_PULSE_COUNT = 3;

const _targetWorldPos = new THREE.Vector3();
const _targetLocalPos = new THREE.Vector3();
const _robotWorldPos = new THREE.Vector3();
const _hoverOffset = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredCamLook = new THREE.Vector3();
const _scaleVec = new THREE.Vector3();
const _tempLabelV = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveVec = new THREE.Vector3();

const _defaultCamPos = new THREE.Vector3(-1.1, 1.8, 13.5);
const _defaultCamLook = new THREE.Vector3(-1.4, 0, 0);
const _coreViewDir = new THREE.Vector3(0.04, 0.13, 0.99).normalize();
const _poleViewDir = new THREE.Vector3(0.08, 0.16, 0.98).normalize();
const _subViewDir = new THREE.Vector3(0.08, 0.14, 0.985).normalize();
const _galaxyViewDir = new THREE.Vector3(0.05, 0.22, 0.974).normalize();
const _frameDir = new THREE.Vector3();
const _frameForward = new THREE.Vector3();
const _themeBaseColor = new THREE.Color();
const _derivedColor = new THREE.Color();
const _themeHsl = { h: 0, s: 0, l: 0 };

function computeThemeNodeTint(
  themeHex: number,
  poleIdx: number,
  depth = 0,
  subIdx = 0,
  isLightScene = false
): number {
  _themeBaseColor.setHex(themeHex);
  _themeBaseColor.getHSL(_themeHsl);
  if (_themeHsl.s < 0.08) {
    const baseL = isLightScene ? 0.34 : 0.78;
    const stepL = ((poleIdx % 5) - 2) * 0.04 + depth * (isLightScene ? -0.025 : 0.03) + ((subIdx % 3) - 1) * 0.02;
    const targetL = THREE.MathUtils.clamp(baseL + stepL, isLightScene ? 0.2 : 0.62, isLightScene ? 0.56 : 0.94);
    const targetS = isLightScene ? 0.14 : 0.12;
    _derivedColor.setHSL(0.6, targetS, targetL);
    return _derivedColor.getHex();
  }
  const hueShift =
    depth === 0
      ? ((poleIdx % 7) - 3) * 0.016
      : ((poleIdx % 5) - 2) * 0.012 + ((subIdx % 5) - 2) * 0.014 + depth * 0.008;
  const h = (_themeHsl.h + hueShift + 1) % 1;
  const s = THREE.MathUtils.clamp(_themeHsl.s * (depth === 0 ? 1.04 : 0.94), 0.45, 0.95);
  const baseL = isLightScene ? Math.min(_themeHsl.l, 0.46) : Math.max(_themeHsl.l, 0.54);
  const lumShift =
    depth === 0
      ? ((poleIdx % 5) - 2) * 0.025
      : depth * 0.028 + ((subIdx % 4) - 1.5) * 0.02;
  const l = THREE.MathUtils.clamp(baseL + lumShift, isLightScene ? 0.26 : 0.42, isLightScene ? 0.62 : 0.8);
  _derivedColor.setHSL(h, s, l);
  return _derivedColor.getHex();
}
const _frameRight = new THREE.Vector3();
const _frameUp = new THREE.Vector3();
const _coreAnchor = new THREE.Vector3();
const _initCamPos = new THREE.Vector3();
const _initCamLook = new THREE.Vector3();

// Pre-allocated vectors for 650ms subjective POV dive, Bezier edges & Galaxy bounding box
const _diveStartPos = new THREE.Vector3();
const _diveStartLook = new THREE.Vector3();
const _diveTargetWorld = new THREE.Vector3();
const _diveEndPos = new THREE.Vector3();
const _diveDir = new THREE.Vector3();
const _edgeA = new THREE.Vector3();
const _edgeB = new THREE.Vector3();
const _edgeMid = new THREE.Vector3();
const _edgePt = new THREE.Vector3();
const _galaxyBox = new THREE.Box3();
const _galaxyCenter = new THREE.Vector3();
const _galaxySize = new THREE.Vector3();
const _galaxyPosTemp = new THREE.Vector3();
const _autoRotOffset = new THREE.Vector3();
const _autoRotAxis = new THREE.Vector3(0, 1, 0);

const AUTO_ROTATE_STORAGE_KEY = 'maestro_universe_autorotate_v1';
const AUTO_ROTATE_BASE_RAD_PER_SEC = 0.24;
const AUTO_ROTATE_RESUME_DELAY = 1.25;

interface AutoRotatePref {
  enabled: boolean;
  speed: number;
}

function readAutoRotatePreference(): AutoRotatePref {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const fallback: AutoRotatePref = {
    enabled: !prefersReducedMotion,
    speed: 0.6,
  };
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(AUTO_ROTATE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AutoRotatePref>;
    const speed =
      typeof parsed.speed === 'number' && Number.isFinite(parsed.speed)
        ? Math.min(3, Math.max(0.1, Math.round(parsed.speed * 10) / 10))
        : fallback.speed;
    const enabled =
      typeof parsed.enabled === 'boolean' ? parsed.enabled : fallback.enabled;
    return { enabled, speed };
  } catch {
    return fallback;
  }
}

function saveAutoRotatePreference(pref: AutoRotatePref): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(AUTO_ROTATE_STORAGE_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function isTypingInField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function disposeObjectTree(
  root: THREE.Object3D,
  sharedTextures?: Set<THREE.Texture>
) {
  root.traverse((child) => {
    child.userData = {};
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Line ||
      child instanceof THREE.Points
    ) {
      child.geometry?.dispose();
      const mat = child.material;
      const disposeMat = (m: THREE.Material) => {
        const record = m as unknown as Record<string, unknown>;
        for (const key of Object.keys(record)) {
          const val = record[key];
          if (val instanceof THREE.Texture && !sharedTextures?.has(val)) {
            val.dispose();
          }
        }
        m.dispose();
      };
      if (Array.isArray(mat)) {
        mat.forEach(disposeMat);
      } else if (mat) {
        disposeMat(mat);
      }
    } else if (child instanceof THREE.Sprite) {
      const mat = child.material;
      if (mat) {
        if (mat.map && !sharedTextures?.has(mat.map)) {
          mat.map.dispose();
        }
        mat.dispose();
      }
    }
  });
  root.clear();
}

function serializeSubTree(subs: SubSphere[] | undefined): unknown[] {
  if (!subs || subs.length === 0) return [];
  return subs.map((s) => ({
    id: s.id,
    name: s.name,
    translationKey: s.translationKey || '',
    status: s.status,
    workStatus: s.workStatus || '',
    accent: s.accentColor || s.customModule?.accentColor || '',
    children: serializeSubTree(s.children),
  }));
}

function getHierarchySignature(data: ProjectData, currentLang: LangCode): string {
  return JSON.stringify({
    lang: currentLang,
    isStudy: Boolean(data.isStudyMode),
    workspaceProfile: data.workspaceProfile || '',
    hasProjectMeta: Boolean(data.projectMeta),
    poles: data.poles.map((p) => ({
      id: p.id,
      name: p.name,
      translationKey: p.translationKey || '',
      studyModule: p.studyModule || '',
      weight: p.weight ?? 0,
      progressPct: p.progressPct ?? 0,
      accent: p.customModule?.accentColor || '',
      subs: serializeSubTree(p.subSpheres),
    })),
    edges: (data.edges || []).map((e) => `${e.id}:${e.fromId}->${e.toId}:${e.kind}`),
  });
}

function getSelectionNodeKey(sel: SelectionState): string {
  if (sel.type === 'control' || sel.poleIdx < 0) return 'control';
  if (sel.type === 'pole') return `pole:${sel.poleIdx}`;
  const path = resolveSubPath(sel);
  return `sub:${sel.poleIdx}:${path.join('.')}`;
}

export function Universe3D({
  projectData,
  selection,
  viewMode,
  lang,
  themeKey,
  appearanceMode = 'night',
  appearancePreference = 'auto',
  surfaceMode = 'galaxy',
  povEnabled,
  effectsEnabled = true,
  isAiActive = false,
  isWorkspaceOpen,
  scanPulseSignal,
  centerSignal = 0,
  galaxyFitSignal = 0,
  onSelect,
  onSphereOpen,
  onToggleAppearance,
  inspectorReservePx,
}: Universe3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const [webglFallback, setWebglFallback] = useState(false);
  const [autoRotatePref, setAutoRotatePref] = useState<AutoRotatePref>(() =>
    readAutoRotatePreference()
  );

  const selectionRef = useRef(selection);
  const viewModeRef = useRef(viewMode);
  const langRef = useRef(lang);
  const themeKeyRef = useRef<AppThemeKey>(themeKey);
  const appearanceModeRef = useRef<AppearanceMode>(appearanceMode);
  const surfaceModeRef = useRef<SurfaceMode>(surfaceMode);
  const povEnabledRef = useRef(povEnabled);
  const effectsEnabledRef = useRef(effectsEnabled);
  const isAiActiveRef = useRef(isAiActive);
  const isWorkspaceOpenRef = useRef(isWorkspaceOpen);
  const inspectorReservePxRef = useRef<number | undefined>(inspectorReservePx);
  const autoRotateEnabledRef = useRef(autoRotatePref.enabled);
  const autoRotateSpeedRef = useRef(autoRotatePref.speed);
  const onSelectRef = useRef(onSelect);
  const onSphereOpenRef = useRef(onSphereOpen);
  const didMountFocusRef = useRef(false);

  selectionRef.current = selection;
  viewModeRef.current = viewMode;
  langRef.current = lang;
  themeKeyRef.current = themeKey;
  appearanceModeRef.current = appearanceMode;
  surfaceModeRef.current = surfaceMode;
  povEnabledRef.current = povEnabled;
  effectsEnabledRef.current = effectsEnabled;
  isAiActiveRef.current = isAiActive;
  isWorkspaceOpenRef.current = isWorkspaceOpen;
  inspectorReservePxRef.current = inspectorReservePx;
  autoRotateEnabledRef.current = autoRotatePref.enabled;
  autoRotateSpeedRef.current = autoRotatePref.speed;
  onSelectRef.current = onSelect;
  onSphereOpenRef.current = onSphereOpen;

  const updateAutoRotatePref = (patch: Partial<AutoRotatePref>) => {
    setAutoRotatePref((prev) => {
      const next: AutoRotatePref = {
        enabled: patch.enabled ?? prev.enabled,
        speed:
          patch.speed !== undefined
            ? Math.min(3, Math.max(0.1, Math.round(patch.speed * 10) / 10))
            : prev.speed,
      };
      autoRotateEnabledRef.current = next.enabled;
      autoRotateSpeedRef.current = next.speed;
      saveAutoRotatePreference(next);
      return next;
    });
  };

  const sceneApiRef = useRef<{
    rebuildHierarchy: (data: ProjectData, currentLang: LangCode, activeTheme: AppThemeKey) => void;
    syncProgressVisuals: (data: ProjectData, currentLang: LangCode) => void;
    triggerScanPulse: (colorHex: number) => void;
    updateControlLabel: (currentLang: LangCode) => void;
    applyTheme: (activeTheme: AppThemeKey) => void;
    applyAppearance: (mode: AppearanceMode, surface: SurfaceMode) => void;
    focusSelection: (sel: SelectionState) => void;
    cancelDiveAndResetFov: () => void;
    centerOnCore: () => void;
    centerOnGalaxy: () => void;
    setRenderingActive: (active: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.32;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.domElement.style.display = viewModeRef.current === '3d' ? 'block' : 'none';
    mount.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    const handleContextRestored = () => {
      setWebglFallback(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const isInitSunset = appearanceModeRef.current === 'sunset';
    const initBgHex = isInitSunset ? 0x261a33 : 0x05070c;
    scene.background = new THREE.Color(initBgHex);
    scene.fog = new THREE.FogExp2(isInitSunset ? 0x4b2b3d : 0x05070c, isInitSunset ? 0.00028 : 0.00028);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const baseFov = 44;
    const camera = new THREE.PerspectiveCamera(
      baseFov,
      window.innerWidth / window.innerHeight,
      0.1,
      25000
    );
    camera.position.copy(_defaultCamPos);

    // Full 360° OrbitControls with smooth inertia & massive galactic zoom-out
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.minDistance = 1.2;
    controls.maxDistance = 6000;
    controls.zoomSpeed = 1.15;
    controls.rotateSpeed = 0.78;
    controls.panSpeed = 0.95;
    controls.target.copy(_defaultCamLook);
    controls.update();

    // Sunset Golden Hour Sky Dome Shader (Deep Twilight Blue #161B33 -> Soft Violet #3B2647 -> Horizon Amber/Peach #8C4A3C / #D98A5F)
    const sunsetSunDirection = new THREE.Vector3(0.76, 0.09, -0.64).normalize();
    const skyDomeGeo = new THREE.SphereGeometry(18000, 40, 28);
    const skyDomeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x161b33) },
        uMid: { value: new THREE.Color(0x3b2647) },
        uHorizon: { value: new THREE.Color(0x8c4a3c) },
        uGlow: { value: new THREE.Color(0xd98a5f) },
        uNadir: { value: new THREE.Color(0x1b1223) },
        uSunDir: { value: sunsetSunDirection.clone() },
      },
      vertexShader: `
        varying vec3 vLocalDir;
        void main() {
          vLocalDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uGlow;
        uniform vec3 uNadir;
        uniform vec3 uSunDir;
        varying vec3 vLocalDir;
        void main() {
          vec3 dir = normalize(vLocalDir);
          float h = dir.y;
          vec3 skyCol = uHorizon;
          if (h >= 0.0) {
            float midMix = smoothstep(0.0, 0.34, h);
            float topMix = smoothstep(0.28, 0.86, h);
            skyCol = mix(uHorizon, uMid, midMix);
            skyCol = mix(skyCol, uZenith, topMix);
          } else {
            float lowMix = smoothstep(0.0, -0.45, h);
            skyCol = mix(uHorizon, uNadir, lowMix);
          }
          float horizonBand = exp(-abs(h - 0.015) * 6.0);
          float sunFacing = pow(max(dot(dir, uSunDir), 0.0), 6.0);
          float sunCore = pow(max(dot(dir, uSunDir), 0.0), 28.0);
          skyCol = mix(skyCol, uGlow, horizonBand * (0.28 + sunFacing * 0.55));
          skyCol += vec3(1.0, 0.70, 0.42) * sunCore * 0.28;
          gl_FragColor = vec4(skyCol, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
    skyDome.renderOrder = -100;
    skyDome.frustumCulled = false;
    skyDome.visible = isInitSunset;
    scene.add(skyDome);

    // Atmospheric & Studio Lighting Rig (supports Deep Anti-Glare Night & Golden Hour Sunset)
    const hemiLight = new THREE.HemisphereLight(0xcbd8f0, 0x05070c, 0.44);
    scene.add(hemiLight);
    const keyLight = new THREE.DirectionalLight(0xeef2fa, 1.48);
    keyLight.position.set(6, 12, 8);
    scene.add(keyLight);
    const sunsetSunLight = new THREE.DirectionalLight(0xffb36b, 0);
    sunsetSunLight.position.copy(sunsetSunDirection).multiplyScalar(160);
    scene.add(sunsetSunLight);

    const initialTheme = THEMES[themeKeyRef.current] || THEMES.white;
    const blueRim = new THREE.PointLight(initialTheme.rimHex, 4.2, 42);
    blueRim.position.set(-5, -2, 4);
    scene.add(blueRim);

    // Procedural Andra-inspired Deep Obsidian, Sapphire-Slate & Champagne Nebula Veil
    const nebCanvas = document.createElement('canvas');
    nebCanvas.width = 256;
    nebCanvas.height = 256;
    const nCtx = nebCanvas.getContext('2d')!;
    const nGrad = nCtx.createRadialGradient(128, 128, 4, 128, 128, 126);
    nGrad.addColorStop(0, 'rgba(210, 224, 255, 0.22)');
    nGrad.addColorStop(0.32, 'rgba(118, 148, 214, 0.11)');
    nGrad.addColorStop(0.68, 'rgba(58, 76, 128, 0.04)');
    nGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    nCtx.fillStyle = nGrad;
    nCtx.beginPath();
    nCtx.arc(128, 128, 126, 0, Math.PI * 2);
    nCtx.fill();
    const nebTex = new THREE.CanvasTexture(nebCanvas);
    nebTex.colorSpace = THREE.SRGBColorSpace;

    const nebulaPalette = [0x6f8fd6, 0x9ab8ff, 0x8d82d6, 0xd4b496, 0x5d90b8];
    const nebulaSprites: Array<{ sprite: THREE.Sprite; baseOpacity: number }> = [];
    // Balanced 10-sprite nebula veil (cuts GPU overdraw ~3x while keeping smooth cosmic depth)
    for (let i = 0; i < 10; i++) {
      const baseOpacity = i < 6 ? 0.24 + Math.random() * 0.14 : 0.16 + Math.random() * 0.12;
      const spriteMat = new THREE.SpriteMaterial({
        map: nebTex,
        color: nebulaPalette[i % nebulaPalette.length],
        transparent: true,
        opacity: baseOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      if (i < 6) {
        const t = (i / 5) * 2 - 1;
        const spread = (Math.random() - 0.5) * 45;
        sprite.position.set(
          t * 190 + (Math.random() - 0.5) * 30,
          t * 62 + spread * 0.5,
          -140 - Math.random() * 110
        );
        const s = 100 + Math.random() * 60;
        sprite.scale.set(s * 1.4, s * 0.85, 1);
      } else {
        const theta = (i / 4) * Math.PI * 2 + Math.random() * 0.5;
        const phi = 0.8 + Math.random() * 1.4;
        const r = 210 + Math.random() * 160;
        sprite.position.set(
          Math.sin(phi) * Math.cos(theta) * r,
          Math.cos(phi) * r * 0.6,
          Math.sin(phi) * Math.sin(theta) * r
        );
        const s = 95 + Math.random() * 75;
        sprite.scale.set(s, s, 1);
      }
      scene.add(sprite);
      nebulaSprites.push({ sprite, baseOpacity });
    }

    // Crisp luminous star texture (64x64, bright pinhole core + silky corona, zero square edges)
    const starCanvas = document.createElement('canvas');
    starCanvas.width = 64;
    starCanvas.height = 64;
    const sCtx = starCanvas.getContext('2d')!;
    sCtx.clearRect(0, 0, 64, 64);
    const sGrad = sCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
    sGrad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    sGrad.addColorStop(0.16, 'rgba(255, 255, 255, 0.96)');
    sGrad.addColorStop(0.34, 'rgba(220, 232, 255, 0.58)');
    sGrad.addColorStop(0.62, 'rgba(170, 196, 240, 0.16)');
    sGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    sCtx.fillStyle = sGrad;
    sCtx.beginPath();
    sCtx.arc(32, 32, 32, 0, Math.PI * 2);
    sCtx.fill();
    const starTex = new THREE.CanvasTexture(starCanvas);
    starTex.colorSpace = THREE.SRGBColorSpace;
    starTex.generateMipmaps = true;
    starTex.minFilter = THREE.LinearMipmapLinearFilter;
    starTex.magFilter = THREE.LinearFilter;

    // Andra-inspired multi-spectral star palette (obsidian titanium, sapphire, cyan, violet-silver, champagne gold)
    const starPalette = [
      new THREE.Color(0xf8faff), // Pure titanium white
      new THREE.Color(0xbbd8ff), // Ice sapphire
      new THREE.Color(0x9ae6ff), // Glacial cyan
      new THREE.Color(0xdde6f5), // Brushed platinum
      new THREE.Color(0xd2c7ff), // Soft violet-silver
      new THREE.Color(0xffe4bd), // Warm champagne gold
      new THREE.Color(0xffbe88), // Subtle amber giant
    ];

    // Helper: place star either on full sphere or biased along an inclined galactic band
    const tiltRad = 0.42;
    const cosTilt = Math.cos(tiltRad);
    const sinTilt = Math.sin(tiltRad);
    function pushStarPosition(out: number[], idx: number, r: number, bandRatio: number) {
      const theta = Math.random() * Math.PI * 2;
      let yNorm: number;
      if (Math.random() < bandRatio) {
        // Concentrated around galactic equator (Gaussian-like spread)
        yNorm = (Math.random() + Math.random() + Math.random() - 1.5) * 0.28;
      } else {
        yNorm = 2 * Math.random() - 1;
      }
      yNorm = Math.max(-0.99, Math.min(0.99, yNorm));
      const sinPhi = Math.sqrt(1 - yNorm * yNorm);
      const sx = sinPhi * Math.cos(theta) * r;
      const sy = yNorm * r * 0.85;
      const sz = sinPhi * Math.sin(theta) * r;
      // Rotate around Z to create a subtle diagonal Milky Way sweep
      const rx = sx * cosTilt - sy * sinTilt;
      const ry = sx * sinTilt + sy * cosTilt;
      out[idx] = rx;
      out[idx + 1] = ry;
      out[idx + 2] = sz;
    }

    // Layer 1: Dense deep stellar dust + inclined Milky Way band (fog disabled so far stars stay razor-sharp)
    const dustCount = 2400;
    const dustGeo = new THREE.BufferGeometry();
    const dustPos = new Array<number>(dustCount * 3);
    const dustColors: number[] = [];
    for (let i = 0; i < dustCount; i++) {
      const r = i < 850 ? 40 + Math.random() * 240 : 280 + Math.random() * 8200;
      pushStarPosition(dustPos, i * 3, r, 0.44);
      const weight = Math.random();
      const col =
        weight < 0.45
          ? starPalette[0]
          : weight < 0.65
            ? starPalette[1]
            : weight < 0.78
              ? starPalette[3]
              : weight < 0.87
                ? starPalette[2]
                : weight < 0.93
                  ? starPalette[4]
                  : starPalette[5];
      dustColors.push(col.r, col.g, col.b);
    }
    dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('color', new THREE.Float32BufferAttribute(dustColors, 3));
    const dustMat = new THREE.PointsMaterial({
      map: starTex,
      size: 2.0,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: isInitSunset ? 0.64 : 0.86,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const dustStars = new THREE.Points(dustGeo, dustMat);
    dustStars.frustumCulled = false;
    scene.add(dustStars);

    // Layer 2: Mid-depth luminous multi-spectral stars with crisp halo
    const mediumCount = 700;
    const mediumGeo = new THREE.BufferGeometry();
    const mediumPos = new Array<number>(mediumCount * 3);
    const mediumColors: number[] = [];
    for (let i = 0; i < mediumCount; i++) {
      const r = i < 280 ? 32 + Math.random() * 190 : 220 + Math.random() * 6200;
      pushStarPosition(mediumPos, i * 3, r, 0.36);
      const col = starPalette[(i * 3) % starPalette.length];
      mediumColors.push(col.r, col.g, col.b);
    }
    mediumGeo.setAttribute('position', new THREE.Float32BufferAttribute(mediumPos, 3));
    mediumGeo.setAttribute('color', new THREE.Float32BufferAttribute(mediumColors, 3));
    const mediumMat = new THREE.PointsMaterial({
      map: starTex,
      size: 3.1,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: isInitSunset ? 0.78 : 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const mediumStars = new THREE.Points(mediumGeo, mediumMat);
    mediumStars.frustumCulled = false;
    scene.add(mediumStars);

    // Layer 3: Hero bright stars with asynchronous organic twinkling & delicate diamond glint
    const twinkleCount = 160;
    const twinkleGeo = new THREE.BufferGeometry();
    const twinklePos = new Float32Array(twinkleCount * 3);
    const twinkleColor = new Float32Array(twinkleCount * 3);
    const twinkleSize = new Float32Array(twinkleCount);
    const twinklePhase = new Float32Array(twinkleCount);
    const twinkleSpeed = new Float32Array(twinkleCount);
    const twinkleGlint = new Float32Array(twinkleCount);
    const twinkleTempPos = new Array<number>(3);
    for (let i = 0; i < twinkleCount; i++) {
      const r = i < 75 ? 30 + Math.random() * 160 : 200 + Math.random() * 4400;
      pushStarPosition(twinkleTempPos, 0, r, 0.25);
      twinklePos[i * 3] = twinkleTempPos[0];
      twinklePos[i * 3 + 1] = twinkleTempPos[1];
      twinklePos[i * 3 + 2] = twinkleTempPos[2];
      const col = starPalette[i % starPalette.length];
      twinkleColor[i * 3] = col.r;
      twinkleColor[i * 3 + 1] = col.g;
      twinkleColor[i * 3 + 2] = col.b;
      const isHero = i % 6 === 0;
      twinkleSize[i] = isHero ? 5.2 + Math.random() * 2.4 : 2.8 + Math.random() * 2.0;
      twinklePhase[i] = Math.random() * Math.PI * 2;
      twinkleSpeed[i] = 0.75 + Math.random() * 1.85;
      twinkleGlint[i] = isHero ? 1.0 : 0.0;
    }
    twinkleGeo.setAttribute('position', new THREE.BufferAttribute(twinklePos, 3));
    twinkleGeo.setAttribute('aColor', new THREE.BufferAttribute(twinkleColor, 3));
    twinkleGeo.setAttribute('aSize', new THREE.BufferAttribute(twinkleSize, 1));
    twinkleGeo.setAttribute('aPhase', new THREE.BufferAttribute(twinklePhase, 1));
    twinkleGeo.setAttribute('aSpeed', new THREE.BufferAttribute(twinkleSpeed, 1));
    twinkleGeo.setAttribute('aGlint', new THREE.BufferAttribute(twinkleGlint, 1));

    const twinkleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTex: { value: starTex },
        uTime: { value: 0 },
        uOpacity: { value: isInitSunset ? 0.9 : 1.0 },
        uTint: { value: new THREE.Color(isInitSunset ? 0xffead4 : 0xffffff) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aGlint;
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vGlint;
        void main() {
          float wave = 0.68 + 0.32 * sin(uTime * aSpeed + aPhase);
          vTwinkle = wave;
          vColor = aColor;
          vGlint = aGlint;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (0.86 + 0.24 * wave);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uOpacity;
        uniform vec3 uTint;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vGlint;
        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float dist = length(uv);
          if (dist > 0.5) discard;
          vec4 tex = texture2D(uTex, gl_PointCoord);
          float glintSpike = 0.0;
          if (vGlint > 0.5) {
            float ax = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 4.5);
            float ay = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 4.5);
            glintSpike = (ax + ay) * 0.55;
          }
          float alpha = max(tex.a, glintSpike) * uOpacity * vTwinkle;
          if (alpha < 0.01) discard;
          vec3 col = vColor * uTint * (0.9 + 0.35 * tex.rgb + glintSpike * 0.6);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const twinkleStars = new THREE.Points(twinkleGeo, twinkleMat);
    twinkleStars.frustumCulled = false;
    scene.add(twinkleStars);

    const planetShaderUniforms = {
      sunDir: sunsetSunDirection.clone(),
      sunColor: new THREE.Color(0xffb36b),
      skyColor: new THREE.Color(0x6d77c2),
      groundColor: new THREE.Color(0x8c4a3c),
    };
    const allOrbMaterials: Array<{
      shaderMat: THREE.ShaderMaterial;
      glowSprite: THREE.Sprite;
    }> = [];

    function createBrightStarOrb(
      radius: number,
      tintHex: number,
      intensity: number,
      userData: {
        type: SelectionState['type'];
        poleIdx: number;
        subIdx: number;
        subPath?: number[];
      }
    ) {
      const orbGroup = new THREE.Group();
      const isSunset = appearanceModeRef.current === 'sunset';

      const shaderMat = new THREE.ShaderMaterial({
        uniforms: {
          uTint: { value: new THREE.Color(tintHex) },
          uIntensity: { value: intensity },
          uSunset: { value: isSunset ? 1.0 : 0.0 },
          uSunDir: { value: planetShaderUniforms.sunDir },
          uSunColor: { value: planetShaderUniforms.sunColor },
          uSkyColor: { value: planetShaderUniforms.skyColor },
          uGroundColor: { value: planetShaderUniforms.groundColor },
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vWorldNormal;
          varying vec3 vViewPosition;
          void main() {
            vNormal = normalize(normalMatrix * normal);
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            vViewPosition = -mvPosition.xyz;
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform vec3 uTint;
          uniform float uIntensity;
          uniform float uSunset;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uSkyColor;
          uniform vec3 uGroundColor;
          varying vec3 vNormal;
          varying vec3 vWorldNormal;
          varying vec3 vViewPosition;
          void main() {
            vec3 normal = normalize(vNormal);
            vec3 viewDir = normalize(vViewPosition);
            float ndotv = max(dot(normal, viewDir), 0.0);

            // Cosmic Night glow shading
            vec3 nightCol = mix(uTint, vec3(1.0, 1.0, 1.0), pow(ndotv, 1.45)) * uIntensity;
            float nightAlpha = clamp(pow(ndotv, 0.8) * 1.2, 0.0, 1.0);

            // Sunset Golden Hour sculpted lighting (key #FFB36B + Hemisphere sky/ground)
            vec3 wNorm = normalize(vWorldNormal);
            float diff = max(dot(wNorm, normalize(uSunDir)), 0.0);
            float hemiMix = wNorm.y * 0.5 + 0.5;
            vec3 hemiFill = mix(uGroundColor, uSkyColor, hemiMix);
            vec3 shadedBase = uTint * (0.28 + diff * 0.82) + hemiFill * (uTint * 0.35 + 0.08);
            vec3 sunHighlight = uSunColor * pow(diff, 2.0) * 0.85;
            float rim = pow(1.0 - ndotv, 2.3);
            vec3 sunsetCol = shadedBase + sunHighlight + mix(uTint, uSunColor, 0.55) * rim * 0.65;

            vec3 finalCol = mix(nightCol, sunsetCol, uSunset);
            float finalAlpha = mix(nightAlpha, 1.0, uSunset);
            gl_FragColor = vec4(finalCol, finalAlpha);
          }
        `,
        transparent: !isSunset,
        blending: isSunset ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: isSunset,
      });

      const hitMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 32), shaderMat);
      hitMesh.userData = userData;
      orbGroup.add(hitMesh);

      const glowSpriteMat = new THREE.SpriteMaterial({
        map: starTex,
        color: tintHex,
        transparent: true,
        opacity: isSunset ? 0.62 : 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowSprite = new THREE.Sprite(glowSpriteMat);
      glowSprite.scale.set(radius * 5.2, radius * 5.2, 1);
      orbGroup.add(glowSprite);

      allOrbMaterials.push({ shaderMat, glowSprite });
      return { group: orbGroup, hitMesh, shaderMat, glowSprite };
    }

    function createAtomOrbitBundles(
      rx: number,
      ry: number,
      numLoops = 3,
      strandsPerLoop = 6,
      opacity = 0.24
    ) {
      const bundleGroup = new THREE.Group();
      for (let l = 0; l < numLoops; l++) {
        const loopContainer = new THREE.Group();
        loopContainer.rotation.z = (l / numLoops) * Math.PI;
        loopContainer.rotation.x = 0.45 + (l % 2) * 0.25;

        for (let s = 0; s < strandsPerLoop; s++) {
          const offsetScale = 0.94 + (s / strandsPerLoop) * 0.12;
          const pts: THREE.Vector3[] = [];
          for (let i = 0; i <= 128; i++) {
            const theta = (i / 128) * Math.PI * 2;
            pts.push(
              new THREE.Vector3(
                Math.cos(theta) * rx * offsetScale,
                Math.sin(theta) * ry * offsetScale,
                Math.sin(theta * 2) * 0.08 * (s - 2)
              )
            );
          }
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          const mat = new THREE.LineBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: opacity * (1 - Math.abs(s - 2) * 0.2),
            blending: THREE.AdditiveBlending,
          });
          loopContainer.add(new THREE.Line(geo, mat));
        }
        bundleGroup.add(loopContainer);
      }
      return bundleGroup;
    }

    function createPlanetaryRingSystem(baseRadius: number, colorHex: number) {
      const sys = new THREE.Group();
      sys.rotation.x = Math.PI / 2.35;
      let accentRingMat: THREE.MeshBasicMaterial | null = null;
      const ringMats: THREE.MeshBasicMaterial[] = [];

      [1.45, 1.75, 2.05].forEach((mult, idx) => {
        const r = baseRadius * mult;
        const ringMat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: idx === 1 ? 0.58 : 0.28,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        });
        if (idx === 1) {
          accentRingMat = ringMat;
        }
        ringMats.push(ringMat);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(r, r + 0.012, 84),
          ringMat
        );
        sys.add(ring);
      });

      const pGeo = new THREE.BufferGeometry();
      const pCoords: number[] = [];
      for (let i = 0; i < 140; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = baseRadius * (1.3 + Math.random() * 0.9);
        pCoords.push(Math.cos(a) * r, Math.sin(a) * r, (Math.random() - 0.5) * 0.25);
      }
      pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pCoords, 3));
      const ringPointsMat = new THREE.PointsMaterial({
        color: colorHex,
        map: starTex,
        size: 0.045,
        transparent: true,
        depthWrite: false,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
      });
      sys.add(new THREE.Points(pGeo, ringPointsMat));
      return { group: sys, accentRingMat, ringMats, ringPointsMat };
    }

    function createParticleHighway(
      startVec: THREE.Vector3,
      endVec: THREE.Vector3,
      colorHex: number
    ) {
      const group = new THREE.Group();
      const linePositions = new Float32Array([
        startVec.x,
        startVec.y,
        startVec.z,
        endVec.x,
        endVec.y,
        endVec.z,
      ]);
      const lineGeo = new THREE.BufferGeometry();
      const lineAttr = new THREE.BufferAttribute(linePositions, 3);
      lineGeo.setAttribute('position', lineAttr);
      const lineMat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
      });
      group.add(new THREE.Line(lineGeo, lineMat));

      const count = 40;
      const pts = new Float32Array(count * 3);
      const particleMeta = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const t = Math.random();
        const ox = (Math.random() - 0.5) * 0.16;
        const oy = (Math.random() - 0.5) * 0.16;
        const oz = (Math.random() - 0.5) * 0.16;
        particleMeta[i * 4] = t;
        particleMeta[i * 4 + 1] = ox;
        particleMeta[i * 4 + 2] = oy;
        particleMeta[i * 4 + 3] = oz;
        pts[i * 3] = startVec.x + (endVec.x - startVec.x) * t + ox;
        pts[i * 3 + 1] = startVec.y + (endVec.y - startVec.y) * t + oy;
        pts[i * 3 + 2] = startVec.z + (endVec.z - startVec.z) * t + oz;
      }
      const pGeo = new THREE.BufferGeometry();
      const pointsAttr = new THREE.BufferAttribute(pts, 3);
      pGeo.setAttribute('position', pointsAttr);
      const pointsMat = new THREE.PointsMaterial({
        color: colorHex,
        map: starTex,
        size: 0.04,
        transparent: true,
        depthWrite: false,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
      });
      group.add(new THREE.Points(pGeo, pointsMat));
      return { group, lineMat, lineAttr, pointsMat, pointsAttr, particleMeta };
    }

    const universe = new THREE.Group();
    universe.position.x = -1.7;
    scene.add(universe);

    const controlOrb = createBrightStarOrb(0.68, initialTheme.hex, 2.2, {
      type: 'control',
      poleIdx: -1,
      subIdx: -1,
    });
    universe.add(controlOrb.group);

    const centralAtomOrbits = createAtomOrbitBundles(4.2, 2.1, 3, 6, 0.14);
    universe.add(centralAtomOrbits);

    // Procedural Andra-inspired Obsidian & Brushed Titanium Maestro Robot
    const robotSystem = createMaestroRobot(
      initialTheme,
      renderer.capabilities.getMaxAnisotropy()
    );
    universe.add(robotSystem.root);
    universe.add(robotSystem.beamPivot);
    universe.add(robotSystem.particlePoints);

    const reticleGroup = new THREE.Group();
    universe.add(reticleGroup);
    const retOuterMat = new THREE.MeshBasicMaterial({
      color: initialTheme.hex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });
    const retOuter = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.445, 64), retOuterMat);
    reticleGroup.add(retOuter);

    let interactiveMeshes: THREE.Object3D[] = [controlOrb.hitMesh];
    let poleGroups: PoleGroupEntry[] = [];
    let labelItems: LabelEntry[] = [];
    let edgeVisuals: EdgeVisualEntry[] = [];
    const subNodeByKey = new Map<string, THREE.Group>();
    const nodeObjById = new Map<string, THREE.Object3D>();
    const edgeGroupRoot = new THREE.Group();
    universe.add(edgeGroupRoot);
    let scanPulseTimer = 0;
    let hoveredNodeKey: string | null = null;
    let hoveredDomLabelKey: string | null = null;

    const dive: DiveState = {
      active: false,
      elapsed: 0,
      duration: 0.65,
      type: 'control',
      poleIdx: -1,
      subIdx: -1,
      subPath: [],
      triggeredDone: false,
    };

    const camGlide: CameraGlideState = {
      active: false,
      elapsed: 0,
      duration: 0.65,
      startPos: new THREE.Vector3(),
      targetPos: _defaultCamPos.clone(),
      startLook: new THREE.Vector3(),
      targetLook: _defaultCamLook.clone(),
      startFov: baseFov,
      targetFov: baseFov,
    };

    function getFreeViewportMetrics() {
      const w = Math.max(window.innerWidth || 1280, 320);
      const h = Math.max(window.innerHeight || 720, 320);
      const panelWidth =
        typeof inspectorReservePxRef.current === 'number'
          ? inspectorReservePxRef.current
          : w < 640
            ? 0
            : w < 1280
              ? 370
              : w < 1536
                ? 410
                : 430;
      const rightReserve = Math.min(panelWidth, w * 0.52);
      const topReserve = 72;
      const bottomReserve = 76;

      const freeW = Math.max(200, w - rightReserve);
      const freeH = Math.max(180, h - topReserve - bottomReserve);
      const freeCenterX = freeW * 0.5;
      const freeCenterY = topReserve + freeH * 0.5;

      const ndcX = (freeCenterX / w) * 2 - 1;
      const ndcY = 1 - (freeCenterY / h) * 2;
      return { w, h, rightReserve, topReserve, bottomReserve, freeW, freeH, ndcX, ndcY };
    }

    function frameWorldTargetInFreeZone(
      worldAnchor: THREE.Vector3,
      viewDir: THREE.Vector3,
      distance: number,
      outPos: THREE.Vector3,
      outLook: THREE.Vector3
    ) {
      const { w, h, ndcX, ndcY } = getFreeViewportMetrics();
      const aspect = w / h;
      const vFov = THREE.MathUtils.degToRad(baseFov);
      const halfH = distance * Math.tan(vFov * 0.5);
      const halfW = halfH * aspect;

      const dir = _frameDir.copy(viewDir).normalize();
      const forward = _frameForward.copy(dir).negate();
      const camRight = _frameRight.crossVectors(forward, camera.up);
      if (camRight.lengthSq() < 1e-6) {
        camRight.set(1, 0, 0);
      } else {
        camRight.normalize();
      }
      const camUp = _frameUp.crossVectors(camRight, forward).normalize();

      outLook
        .copy(worldAnchor)
        .addScaledVector(camRight, -ndcX * halfW)
        .addScaledVector(camUp, -ndcY * halfH);
      outPos.copy(outLook).addScaledVector(dir, distance);
    }

    function computeControlCenterFrame(
      outPos: THREE.Vector3,
      outLook: THREE.Vector3
    ) {
      universe.updateMatrixWorld(true);
      controlOrb.group.getWorldPosition(_coreAnchor);
      const { w, h, freeW, freeH } = getFreeViewportMetrics();
      const vFov = THREE.MathUtils.degToRad(baseFov);
      const tanHalfV = Math.tan(vFov * 0.5);
      const tanHalfH = tanHalfV * (w / h);
      const freeTanHalfV = tanHalfV * (freeH / h);
      const freeTanHalfH = tanHalfH * (freeW / w);
      const minTan = Math.max(0.12, Math.min(freeTanHalfV, freeTanHalfH));
      const coreRadius = 4.6;
      const fitDist = THREE.MathUtils.clamp((coreRadius / minTan) * 1.12, 13.8, 28);
      frameWorldTargetInFreeZone(_coreAnchor, _coreViewDir, fitDist, outPos, outLook);
    }

    // Apply responsive initial framing once controlOrb is mounted in universe
    computeControlCenterFrame(_initCamPos, _initCamLook);
    camera.position.copy(_initCamPos);
    controls.target.copy(_initCamLook);
    controls.update();
    camGlide.targetPos.copy(_initCamPos);
    camGlide.targetLook.copy(_initCamLook);

    function setFlashVisual(opacity: number, scale: number) {
      const el = flashRef.current;
      if (!el) return;
      el.style.opacity = String(opacity);
      el.style.transform = `scale(${scale})`;
    }

    function startCameraGlide(
      targetPos: THREE.Vector3,
      targetLook: THREE.Vector3,
      duration = 0.65
    ) {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (prefersReducedMotion) {
        camGlide.active = false;
        camera.position.copy(targetPos);
        controls.target.copy(targetLook);
        camera.fov = baseFov;
        camera.updateProjectionMatrix();
        controls.update();
        return;
      }
      camGlide.startPos.copy(camera.position);
      camGlide.targetPos.copy(targetPos);
      camGlide.startLook.copy(controls.target);
      camGlide.targetLook.copy(targetLook);
      camGlide.startFov = camera.fov;
      camGlide.targetFov = baseFov;
      camGlide.elapsed = 0;
      camGlide.duration = duration;
      camGlide.active = true;
    }

    function computeDesiredCameraForSelection(sel: SelectionState) {
      universe.updateMatrixWorld(true);
      if (sel.type === 'pole' && sel.poleIdx >= 0 && poleGroups[sel.poleIdx]) {
        poleGroups[sel.poleIdx].group.getWorldPosition(_targetWorldPos);
        frameWorldTargetInFreeZone(
          _targetWorldPos,
          _poleViewDir,
          6.4,
          _desiredCamPos,
          _desiredCamLook
        );
        return;
      }
      if (sel.type === 'sub' && sel.poleIdx >= 0) {
        const path = resolveSubPath(sel);
        const key = `${sel.poleIdx}:${path.join('.')}`;
        const subGroup =
          subNodeByKey.get(key) ||
          poleGroups[sel.poleIdx]?.subMeshes[sel.subIdx]?.orbGroup;
        if (subGroup) {
          subGroup.getWorldPosition(_targetWorldPos);
          const isDeep = path.length >= 2;
          frameWorldTargetInFreeZone(
            _targetWorldPos,
            _subViewDir,
            isDeep ? 3.5 : 5.3,
            _desiredCamPos,
            _desiredCamLook
          );
          return;
        }
      }
      computeControlCenterFrame(_desiredCamPos, _desiredCamLook);
    }

    function handleSphereInteraction(
      type: SelectionState['type'],
      poleIdx: number,
      subIdx: number,
      subPath?: number[]
    ) {
      const normalizedPath =
        type === 'sub'
          ? subPath && subPath.length > 0
            ? subPath
            : subIdx >= 0
              ? [subIdx]
              : []
          : [];
      const topSubIdx = normalizedPath.length > 0 ? normalizedPath[0] : subIdx;

      onSelectRef.current(type, poleIdx, topSubIdx, normalizedPath);

      if (type === 'control') {
        dive.active = false;
        setFlashVisual(0, 0.7);
        return;
      }

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      if (!povEnabledRef.current || prefersReducedMotion) {
        dive.active = false;
        setFlashVisual(0, 0.7);
        onSphereOpenRef.current(type, poleIdx, topSubIdx, normalizedPath);
        return;
      }

      const targetGroup =
        type === 'sub'
          ? subNodeByKey.get(`${poleIdx}:${normalizedPath.join('.')}`) ||
            poleGroups[poleIdx]?.subMeshes[topSubIdx]?.orbGroup
          : poleGroups[poleIdx]?.poleOrbGroup;

      if (!targetGroup) {
        onSphereOpenRef.current(type, poleIdx, topSubIdx, normalizedPath);
        return;
      }

      camGlide.active = false;
      _diveStartPos.copy(camera.position);
      _diveStartLook.copy(controls.target);
      dive.active = true;
      dive.elapsed = 0;
      dive.duration = 0.65;
      dive.type = type;
      dive.poleIdx = poleIdx;
      dive.subIdx = topSubIdx;
      dive.subPath = normalizedPath;
      dive.triggeredDone = false;
      const activeTheme = THEMES[themeKeyRef.current] || THEMES.white;
      setBeamColor(activeTheme.hex);
    }

    function setBeamColor(hex: number) {
      robotSystem.setScanColor(hex);
      retOuterMat.color.setHex(hex);
    }

    function applyThemeToScene(activeThemeKey: AppThemeKey) {
      const th = THEMES[activeThemeKey] || THEMES.white;
      const isLightScene =
        surfaceModeRef.current === 'editorial' || appearanceModeRef.current === 'day';
      const isSunset =
        appearanceModeRef.current === 'sunset' && surfaceModeRef.current !== 'editorial';
      const lineBlend = isLightScene ? THREE.NormalBlending : THREE.AdditiveBlending;

      const coreTint = isLightScene
        ? computeThemeNodeTint(th.hex, 0, 0, 0, true)
        : th.hex;
      controlOrb.shaderMat.uniforms.uTint.value.setHex(coreTint);
      controlOrb.glowSprite.material.color.setHex(coreTint);
      blueRim.color.setHex(th.rimHex);
      robotSystem.applyTheme(th);
      if (scanPulseTimer <= 0) {
        setBeamColor(coreTint);
      }

      centralAtomOrbits.traverse((obj) => {
        if (obj instanceof THREE.Line) {
          const mat = obj.material as THREE.LineBasicMaterial;
          mat.color.setHex(coreTint);
          mat.blending = lineBlend;
          mat.opacity = isLightScene ? 0.2 : isSunset ? 0.18 : 0.2;
          mat.needsUpdate = true;
        }
      });

      poleGroups.forEach((pg) => {
        const pTint = computeThemeNodeTint(th.hex, pg.poleIdx, 0, 0, isLightScene);
        pg.orbShaderMat.uniforms.uTint.value.setHex(pTint);
        pg.orbGlowSprite.material.color.setHex(pTint);

        pg.ringMats.forEach((rMat, rIdx) => {
          const ringTint =
            rIdx === 1
              ? pTint
              : computeThemeNodeTint(th.hex, pg.poleIdx + rIdx, 1, rIdx, isLightScene);
          rMat.color.setHex(ringTint);
          rMat.blending = lineBlend;
          rMat.opacity = isLightScene
            ? rIdx === 1
              ? 0.48
              : 0.24
            : rIdx === 1
              ? 0.62
              : 0.3;
          rMat.needsUpdate = true;
        });

        pg.ringPointsMat.color.setHex(pTint);
        pg.ringPointsMat.blending = lineBlend;
        pg.ringPointsMat.opacity = isLightScene ? 0.5 : 0.72;
        pg.ringPointsMat.needsUpdate = true;

        pg.highwayLineMat.color.setHex(pTint);
        pg.highwayLineMat.blending = lineBlend;
        pg.highwayLineMat.opacity = isLightScene ? 0.28 : 0.32;
        pg.highwayLineMat.needsUpdate = true;

        pg.highwayPointsMat.color.setHex(pTint);
        pg.highwayPointsMat.blending = lineBlend;
        pg.highwayPointsMat.opacity = isLightScene ? 0.48 : 0.72;
        pg.highwayPointsMat.needsUpdate = true;

        pg.subMeshes.forEach((sm) => {
          const sTint = computeThemeNodeTint(
            th.hex,
            pg.poleIdx,
            sm.depth,
            sm.subIdx,
            isLightScene
          );
          sm.shaderMat.uniforms.uTint.value.setHex(sTint);
          sm.glowSprite.material.color.setHex(sTint);
          if (sm.miniRingMat) {
            sm.miniRingMat.color.setHex(sTint);
            sm.miniRingMat.blending = lineBlend;
            sm.miniRingMat.opacity = isLightScene ? 0.4 : 0.52;
            sm.miniRingMat.needsUpdate = true;
          }
          sm.connectorMat.color.setHex(sTint);
          sm.connectorMat.blending = lineBlend;
          sm.connectorMat.opacity = isLightScene
            ? sm.depth === 1
              ? 0.34
              : 0.26
            : sm.depth === 1
              ? 0.38
              : 0.28;
          sm.connectorMat.needsUpdate = true;
        });
      });

      edgeVisuals.forEach((ev) => {
        const edgeTint = computeThemeNodeTint(
          th.hex,
          ev.edgeIdx,
          ev.kind === 'financial' ? 1 : ev.kind === 'data' ? 2 : 0,
          ev.edgeIdx,
          isLightScene
        );
        ev.lineMat.color.setHex(edgeTint);
        ev.lineMat.blending = lineBlend;
        ev.lineMat.opacity = isLightScene ? 0.48 : 0.65;
        ev.lineMat.needsUpdate = true;

        ev.pulseMat.color.setHex(edgeTint);
        ev.pulseMat.blending = lineBlend;
        ev.pulseMat.opacity = isLightScene ? 0.72 : 0.95;
        ev.pulseMat.needsUpdate = true;
      });
    }

    function applyAppearanceToScene(mode: AppearanceMode, surface: SurfaceMode) {
      const isEditorial = surface === 'editorial';
      const isDay = mode === 'day';
      const isLightScene = isEditorial || isDay;
      const isSunset = mode === 'sunset' && !isEditorial;
      const showSculptedSpheres = isLightScene || isSunset;

      skyDome.visible = !isEditorial && (isSunset || isDay);

      if (isEditorial) {
        // Editorial Ivory surface (#F6F5F2): glare-free drafting paper across all 3 ambiences
        const bgHex = mode === 'sunset' ? 0xf3efea : 0xf6f5f2;
        scene.background = new THREE.Color(bgHex);
        scene.fog = new THREE.FogExp2(bgHex, 0.0002);

        hemiLight.color.setHex(0xffffff);
        hemiLight.groundColor.setHex(0xd6d3cb);
        hemiLight.intensity = 1.45;

        keyLight.color.setHex(mode === 'sunset' ? 0xfff0df : 0xf8fafc);
        keyLight.intensity = 1.15;
        keyLight.position.set(10, 18, 16);

        sunsetSunLight.intensity = 0;

        dustStars.visible = false;
        mediumStars.visible = false;
        twinkleStars.visible = false;
        nebulaSprites.forEach((n) => {
          n.sprite.visible = false;
        });
      } else if (isDay) {
        // Day Mode (#EDF1F6 -> #E2E8F0): airy matte slate-blue daylight sky
        skyDomeMat.uniforms.uZenith.value.setHex(0xedf1f6);
        skyDomeMat.uniforms.uMid.value.setHex(0xe8eef4);
        skyDomeMat.uniforms.uHorizon.value.setHex(0xe2e8f0);
        skyDomeMat.uniforms.uGlow.value.setHex(0xdce5ef);
        skyDomeMat.uniforms.uNadir.value.setHex(0xd8e1ec);

        scene.background = new THREE.Color(0xedf1f6);
        scene.fog = new THREE.FogExp2(0xe6ecf3, 0.0002);

        hemiLight.color.setHex(0xf8fafc);
        hemiLight.groundColor.setHex(0xcbd5e1);
        hemiLight.intensity = 1.5;

        keyLight.color.setHex(0xf8fafc);
        keyLight.intensity = 1.2;
        keyLight.position.set(10, 18, 16);

        sunsetSunLight.intensity = 0;

        dustStars.visible = true;
        mediumStars.visible = false;
        twinkleStars.visible = false;
        dustMat.color.setHex(0x64748b);
        dustMat.opacity = 0.14;
        dustMat.blending = THREE.NormalBlending;
        dustMat.needsUpdate = true;

        nebulaSprites.forEach((n) => {
          n.sprite.visible = false;
        });
      } else if (isSunset) {
        // Muted Amber/Copper Sunset (#140F12 -> #1E1514, low saturation)
        skyDomeMat.uniforms.uZenith.value.setHex(0x140f12);
        skyDomeMat.uniforms.uMid.value.setHex(0x181113);
        skyDomeMat.uniforms.uHorizon.value.setHex(0x1e1514);
        skyDomeMat.uniforms.uGlow.value.setHex(0x523426);
        skyDomeMat.uniforms.uNadir.value.setHex(0x120d10);

        scene.background = new THREE.Color(0x140f12);
        scene.fog = new THREE.FogExp2(0x181113, 0.00026);

        hemiLight.color.setHex(0x8c7066);
        hemiLight.groundColor.setHex(0x281a16);
        hemiLight.intensity = 0.9;

        keyLight.color.setHex(0xe8c7ab);
        keyLight.intensity = 1.05;
        keyLight.position.set(-16, 26, 20);

        sunsetSunLight.color.setHex(0xc9895b);
        sunsetSunLight.intensity = 1.35;

        dustStars.visible = true;
        mediumStars.visible = true;
        twinkleStars.visible = true;
        dustMat.color.setHex(0xffffff);
        dustMat.opacity = 0.62;
        dustMat.blending = THREE.AdditiveBlending;
        dustMat.needsUpdate = true;
        mediumMat.color.setHex(0xffe7cf);
        mediumMat.opacity = 0.78;
        twinkleMat.uniforms.uTint.value.setHex(0xffead4);
        twinkleMat.uniforms.uOpacity.value = 0.9;

        nebulaSprites.forEach((n, idx) => {
          n.sprite.visible = true;
          n.sprite.material.opacity = n.baseOpacity * 0.52;
          n.sprite.material.color.setHex(
            idx % 3 === 0 ? 0xc08259 : idx % 3 === 1 ? 0x7b65a8 : 0x9c7260
          );
        });
      } else {
        // Deep Obsidian Night (#04060C): crisp multi-spectral Andra-inspired cosmic field
        scene.background = new THREE.Color(0x04060c);
        scene.fog = new THREE.FogExp2(0x04060c, 0.00028);

        hemiLight.color.setHex(0xbdcce6);
        hemiLight.groundColor.setHex(0x04060c);
        hemiLight.intensity = 0.44;

        keyLight.color.setHex(0xe2e8f0);
        keyLight.intensity = 1.38;
        keyLight.position.set(6, 12, 8);

        sunsetSunLight.intensity = 0;

        dustStars.visible = true;
        mediumStars.visible = true;
        twinkleStars.visible = true;
        dustMat.color.setHex(0xffffff);
        dustMat.opacity = 0.84;
        dustMat.blending = THREE.AdditiveBlending;
        dustMat.needsUpdate = true;
        mediumMat.color.setHex(0xffffff);
        mediumMat.opacity = 0.95;
        twinkleMat.uniforms.uTint.value.setHex(0xffffff);
        twinkleMat.uniforms.uOpacity.value = 1.0;

        nebulaSprites.forEach((n, idx) => {
          n.sprite.visible = true;
          n.sprite.material.opacity = n.baseOpacity * 0.58;
          n.sprite.material.color.setHex(nebulaPalette[idx % nebulaPalette.length]);
        });
      }

      applyThemeToScene(themeKeyRef.current);

      for (let i = 0; i < allOrbMaterials.length; i++) {
        const entry = allOrbMaterials[i];
        entry.shaderMat.uniforms.uSunset.value = showSculptedSpheres ? 1.0 : 0.0;
        entry.shaderMat.transparent = !showSculptedSpheres;
        entry.shaderMat.blending = showSculptedSpheres
          ? THREE.NormalBlending
          : THREE.AdditiveBlending;
        entry.shaderMat.depthWrite = showSculptedSpheres;
        entry.shaderMat.needsUpdate = true;
        entry.glowSprite.visible = !isEditorial;
        entry.glowSprite.material.opacity = isDay
          ? 0.18
          : isSunset
            ? 0.42
            : 0.56;
        entry.glowSprite.material.blending = isLightScene
          ? THREE.NormalBlending
          : THREE.AdditiveBlending;
        entry.glowSprite.material.needsUpdate = true;
      }
    }

    const sharedTextures = new Set<THREE.Texture>([
      nebTex,
      starTex,
      envTarget.texture,
    ]);
    let lastHierarchySignature = '';

    function rebuildHierarchy(
      data: ProjectData,
      currentLang: LangCode,
      activeThemeKey: AppThemeKey,
      force = false
    ) {
      const nextSig = getHierarchySignature(data, currentLang);
      if (!force && nextSig === lastHierarchySignature) {
        return;
      }
      lastHierarchySignature = nextSig;

      const th = THEMES[activeThemeKey] || THEMES.white;
      poleGroups.forEach((pg) => {
        universe.remove(pg.group);
        universe.remove(pg.highway);
        disposeObjectTree(pg.group, sharedTextures);
        disposeObjectTree(pg.highway, sharedTextures);
      });
      poleGroups = [];
      subNodeByKey.clear();
      nodeObjById.clear();
      nodeObjById.set('control', controlOrb.group);
      edgeVisuals = [];
      disposeObjectTree(edgeGroupRoot, sharedTextures);
      interactiveMeshes = [controlOrb.hitMesh];

      // Reset orb materials list preserving controlOrb
      allOrbMaterials.length = 0;
      allOrbMaterials.push({
        shaderMat: controlOrb.shaderMat,
        glowSprite: controlOrb.glowSprite,
      });

      const labelsLayer = labelsRef.current;
      labelItems.forEach((item) => {
        item.el.onclick = null;
        item.el.onmouseenter = null;
        item.el.onmouseleave = null;
        item.el.remove();
      });
      labelItems = [];
      if (labelsLayer) {
        labelsLayer.innerHTML = '';
      }

      if (labelsLayer) {
        const coreLbl = document.createElement('button');
        coreLbl.type = 'button';
        coreLbl.className =
          'maestro-3d-label absolute top-0 left-0 text-[13px] font-medium tracking-wider text-[#E8ECF4] whitespace-nowrap pointer-events-auto cursor-pointer [text-shadow:0_0_10px_rgba(0,0,0,0.95)] bg-transparent border-0 will-change-transform';
        coreLbl.innerText = translateKey(currentLang, 'scene.controlLabel');
        coreLbl.onclick = () => handleSphereInteraction('control', -1, -1);
        coreLbl.onmouseenter = () => {
          hoveredDomLabelKey = 'control';
        };
        coreLbl.onmouseleave = () => {
          if (hoveredDomLabelKey === 'control') hoveredDomLabelKey = null;
        };
        labelsLayer.appendChild(coreLbl);
        labelItems.push({
          el: coreLbl,
          obj: controlOrb.group,
          offsetY: -0.95,
          nodeKey: 'control',
          isControl: true,
          depth: 0,
        });
      }

      const buildSubOrbitalTree = (
        subs: SubSphere[],
        parentGroup: THREE.Group,
        pIdx: number,
        prefixPath: number[],
        depth: number,
        subMeshesCollector: SubMeshEntry[]
      ) => {
        if (depth > 6 || !subs || subs.length === 0) return;
        const orbitR =
          depth === 1
            ? 2.05
            : Math.max(0.68, 1.24 * Math.pow(0.74, depth - 2));
        const orbR =
          depth === 1
            ? 0.16
            : Math.max(0.06, 0.135 * Math.pow(0.74, depth - 1));
        const lblOffset =
          depth === 1
            ? -0.36
            : -Math.max(0.2, 0.3 * Math.pow(0.78, depth - 1));

        subs.forEach((sub, sIdx) => {
          const path = [...prefixPath, sIdx];
          const pathKey = `${pIdx}:${path.join('.')}`;
          const nodeKey = `sub:${pathKey}`;
          const angle =
            (sIdx / Math.max(subs.length, 1)) * Math.PI * 2 + depth * 0.45;
          const sx = Math.cos(angle) * orbitR;
          const sy = Math.sin(angle) * orbitR * 0.72;
          const sz = Math.sin(angle * 1.4) * orbitR * 0.34;

          const isLightScene =
            surfaceModeRef.current === 'editorial' || appearanceModeRef.current === 'day';
          const sTint = computeThemeNodeTint(th.hex, pIdx, depth, sIdx, isLightScene);

          const subOrb = createBrightStarOrb(orbR, sTint, 1.9, {
            type: 'sub',
            poleIdx: pIdx,
            subIdx: path[0],
            subPath: path,
          });
          subOrb.group.position.set(sx, sy, sz);
          parentGroup.add(subOrb.group);
          interactiveMeshes.push(subOrb.hitMesh);
          subNodeByKey.set(pathKey, subOrb.group);
          nodeObjById.set(sub.id, subOrb.group);

          let miniRingMat: THREE.MeshBasicMaterial | null = null;
          if ((sub.children && sub.children.length > 0) || sub.customModule) {
            miniRingMat = new THREE.MeshBasicMaterial({
              color: sTint,
              transparent: true,
              opacity: isLightScene ? 0.4 : 0.52,
              side: THREE.DoubleSide,
              blending: isLightScene ? THREE.NormalBlending : THREE.AdditiveBlending,
            });
            const miniRing = new THREE.Mesh(
              new THREE.RingGeometry(orbR * 1.48, orbR * 1.62, 48),
              miniRingMat
            );
            miniRing.rotation.x = Math.PI / 2.4;
            subOrb.group.add(miniRing);
          }

          const subPositions = new Float32Array([0, 0, 0, sx, sy, sz]);
          const subLineGeo = new THREE.BufferGeometry();
          const connectorAttr = new THREE.BufferAttribute(subPositions, 3);
          subLineGeo.setAttribute('position', connectorAttr);
          const connectorMat = new THREE.LineBasicMaterial({
            color: sTint,
            transparent: true,
            opacity: depth === 1 ? 0.36 : 0.26,
            blending: isLightScene ? THREE.NormalBlending : THREE.AdditiveBlending,
          });
          parentGroup.add(new THREE.Line(subLineGeo, connectorMat));

          const subDoneRatio = computeSubSphereCompletion(sub);
          subOrb.shaderMat.uniforms.uIntensity.value = 1.65 + subDoneRatio * 0.75;

          subMeshesCollector.push({
            orbGroup: subOrb.group,
            shaderMat: subOrb.shaderMat,
            glowSprite: subOrb.glowSprite,
            miniRingMat,
            connectorMat,
            connectorAttr,
            baseRadius: orbR,
            baseAngle: angle,
            orbitR,
            orbitSpeed: (depth === 1 ? 0.065 : 0.095) * (sIdx % 2 === 0 ? 1 : -0.82),
            doneRatio: subDoneRatio,
            pathKey,
            subPath: path,
            depth,
            subIdx: sIdx,
          });

          if (labelsLayer) {
            const subLbl = document.createElement('button');
            subLbl.type = 'button';
            subLbl.className = `maestro-3d-label absolute top-0 left-0 ${
              depth === 1 ? 'text-[11px] text-zinc-200' : 'text-[10px] text-sky-200/90'
            } font-normal tracking-wide whitespace-nowrap pointer-events-auto cursor-pointer [text-shadow:0_0_8px_rgba(0,0,0,0.98)] hover:text-white bg-transparent border-0 will-change-transform`;
            subLbl.innerText = getLocalizedNodeTitle(sub, currentLang);
            subLbl.onclick = () =>
              handleSphereInteraction('sub', pIdx, path[0], path);
            subLbl.onmouseenter = () => {
              hoveredDomLabelKey = nodeKey;
            };
            subLbl.onmouseleave = () => {
              if (hoveredDomLabelKey === nodeKey) hoveredDomLabelKey = null;
            };
            labelsLayer.appendChild(subLbl);
            labelItems.push({
              el: subLbl,
              obj: subOrb.group,
              offsetY: lblOffset,
              nodeKey,
              depth,
              poleIdx: pIdx,
            });
          }

          if (sub.children && sub.children.length > 0) {
            buildSubOrbitalTree(
              sub.children,
              subOrb.group,
              pIdx,
              path,
              depth + 1,
              subMeshesCollector
            );
          }
        });
      };

      const total = data.poles.length;
      const useSpiralGalaxy = total > 8;
      data.poles.forEach((pole, pIdx) => {
        let px = 0;
        let py = 0;
        let pz = 0;
        let baseAngle = 0;
        let orbitRX = 6.8;
        let orbitRZ = 1.55;
        let orbitRY = 3.85;
        let orbitSpeed = 0.018;
        if (!useSpiralGalaxy) {
          baseAngle = (pIdx / Math.max(total, 1)) * Math.PI * 2 - Math.PI * 0.75;
          px = Math.cos(baseAngle) * orbitRX;
          py = Math.sin(baseAngle) * orbitRY;
          pz = Math.sin(baseAngle * 2) * orbitRZ;
          orbitSpeed = 0.018;
        } else {
          // Generous spiral / Fibonacci galactic placement so planets and moons stay clearly separated
          const spiralR = 7.4 + Math.sqrt(pIdx + 1) * 4.6;
          baseAngle = pIdx * 2.3999632297;
          orbitRX = spiralR;
          orbitRZ = spiralR * 0.88;
          orbitRY = Math.sin(pIdx * 0.78) * (2.2 + Math.min(32, Math.sqrt(total) * 1.6));
          px = Math.cos(baseAngle) * orbitRX;
          pz = Math.sin(baseAngle) * orbitRZ;
          py = orbitRY;
          orbitSpeed = 0.014 / (1 + pIdx * 0.06);
        }

        const group = new THREE.Group();
        group.position.set(px, py, pz);
        universe.add(group);
        nodeObjById.set(pole.id, group);

        const isLightScene =
          surfaceModeRef.current === 'editorial' || appearanceModeRef.current === 'day';
        const pTint = computeThemeNodeTint(th.hex, pIdx, 0, 0, isLightScene);
        const isNeutralThemeBound = true;

        const highwayData = createParticleHighway(
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(px, py, pz),
          pTint
        );
        const highway = highwayData.group;
        universe.add(highway);

        const isAdaptiveProject =
          data.workspaceProfile === 'projet' || Boolean(data.projectMeta);
        const weight = Math.max(
          1,
          Math.min(5, Math.round(pole.weight ?? 2 + Math.min(3, pole.subSpheres.length)))
        );
        const doneRatio = computePoleProgressRatio(pole);

        const poleRadius = isAdaptiveProject
          ? 0.32 + weight * 0.052 + doneRatio * 0.075
          : 0.42;
        const orbIntensity = isAdaptiveProject
          ? 1.65 + doneRatio * 0.95
          : 1.85 + doneRatio * 0.5;

        const poleOrb = createBrightStarOrb(poleRadius, pTint, orbIntensity, {
          type: 'pole',
          poleIdx: pIdx,
          subIdx: -1,
        });
        group.add(poleOrb.group);
        interactiveMeshes.push(poleOrb.hitMesh);

        const ringSys = createPlanetaryRingSystem(poleRadius * 1.1, pTint);
        const planetaryRings = ringSys.group;
        group.add(planetaryRings);

        let poleLblEl: HTMLButtonElement | null = null;
        if (labelsLayer) {
          const nodeKey = `pole:${pIdx}`;
          const poleLbl = document.createElement('button');
          poleLbl.type = 'button';
          poleLbl.className =
            'maestro-3d-label absolute top-0 left-0 text-[13px] font-medium tracking-wide text-[#E8ECF4] whitespace-nowrap pointer-events-auto cursor-pointer [text-shadow:0_0_10px_rgba(0,0,0,0.95)] bg-transparent border-0 will-change-transform';
          const localizedPoleName = getLocalizedNodeTitle(pole, currentLang);
          poleLbl.innerText = isAdaptiveProject || doneRatio > 0
            ? `${localizedPoleName} · ${Math.round(doneRatio * 100)}%`
            : localizedPoleName;
          poleLbl.onclick = () => handleSphereInteraction('pole', pIdx, -1);
          poleLbl.onmouseenter = () => {
            hoveredDomLabelKey = nodeKey;
          };
          poleLbl.onmouseleave = () => {
            if (hoveredDomLabelKey === nodeKey) hoveredDomLabelKey = null;
          };
          labelsLayer.appendChild(poleLbl);
          poleLblEl = poleLbl;
          labelItems.push({
            el: poleLbl,
            obj: poleOrb.group,
            offsetY: -(poleRadius + 0.36),
            nodeKey,
            depth: 0,
            poleIdx: pIdx,
          });
        }

        const subMeshes: SubMeshEntry[] = [];
        buildSubOrbitalTree(pole.subSpheres, group, pIdx, [], 1, subMeshes);

        poleGroups.push({
          poleIdx: pIdx,
          group,
          highway,
          highwayLineMat: highwayData.lineMat,
          highwayLineAttr: highwayData.lineAttr,
          highwayPointsMat: highwayData.pointsMat,
          highwayPointsAttr: highwayData.pointsAttr,
          highwayMeta: highwayData.particleMeta,
          poleOrbGroup: poleOrb.group,
          planetaryRings,
          ringMats: ringSys.ringMats,
          ringPointsMat: ringSys.ringPointsMat,
          isNeutralThemeBound,
          orbShaderMat: poleOrb.shaderMat,
          orbGlowSprite: poleOrb.glowSprite,
          baseRadius: poleRadius,
          accentRingMat: ringSys.accentRingMat,
          labelEl: poleLblEl,
          isAdaptiveProject,
          doneRatio,
          useSpiral: useSpiralGalaxy,
          baseAngle,
          orbitRX,
          orbitRZ,
          orbitRY,
          orbitSpeed,
          subMeshes,
        });
      });

      const isLightSceneNow =
        surfaceModeRef.current === 'editorial' || appearanceModeRef.current === 'day';
      (data.edges || []).forEach((edge, eIdx) => {
        if (!nodeObjById.has(edge.fromId) || !nodeObjById.has(edge.toId)) return;
        const colorHex = computeThemeNodeTint(
          th.hex,
          eIdx,
          edge.kind === 'financial' ? 1 : edge.kind === 'data' ? 2 : 0,
          eIdx,
          isLightSceneNow
        );
        const linePositions = new Float32Array((EDGE_SEGMENTS + 1) * 3);
        const lineGeo = new THREE.BufferGeometry();
        const lineAttr = new THREE.BufferAttribute(linePositions, 3);
        lineGeo.setAttribute('position', lineAttr);
        const lineMat = new THREE.LineBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: isLightSceneNow ? 0.48 : 0.65,
          blending: isLightSceneNow ? THREE.NormalBlending : THREE.AdditiveBlending,
        });
        const line = new THREE.Line(lineGeo, lineMat);
        edgeGroupRoot.add(line);

        const pulsePositions = new Float32Array(EDGE_PULSE_COUNT * 3);
        const pulseGeo = new THREE.BufferGeometry();
        const pulseAttr = new THREE.BufferAttribute(pulsePositions, 3);
        pulseGeo.setAttribute('position', pulseAttr);
        const pulseMat = new THREE.PointsMaterial({
          color: colorHex,
          map: starTex,
          size: 0.24,
          transparent: true,
          opacity: isLightSceneNow ? 0.72 : 0.95,
          blending: isLightSceneNow ? THREE.NormalBlending : THREE.AdditiveBlending,
          depthWrite: false,
        });
        const pulses = new THREE.Points(pulseGeo, pulseMat);
        edgeGroupRoot.add(pulses);

        edgeVisuals.push({
          fromId: edge.fromId,
          toId: edge.toId,
          kind: edge.kind,
          edgeIdx: eIdx,
          line,
          lineMat,
          lineAttr,
          pulses,
          pulseMat,
          pulseAttr,
          speed: 0.28 + (eIdx % 3) * 0.08,
        });
      });
      applyAppearanceToScene(appearanceModeRef.current, surfaceModeRef.current);
    }

    function centerOnGalaxy() {
      dive.active = false;
      dive.triggeredDone = false;
      setFlashVisual(0, 0.7);
      universe.updateMatrixWorld(true);

      if (poleGroups.length === 0) {
        computeControlCenterFrame(_desiredCamPos, _desiredCamLook);
        startCameraGlide(_desiredCamPos, _desiredCamLook, 0.72);
      } else {
        controlOrb.group.getWorldPosition(_coreAnchor);
        let maxRadial = 5.4;

        for (let i = 0; i < poleGroups.length; i++) {
          const pg = poleGroups[i];
          pg.group.getWorldPosition(_galaxyPosTemp);
          const poleDist = _galaxyPosTemp.distanceTo(_coreAnchor) + pg.baseRadius + 0.9;
          if (poleDist > maxRadial) maxRadial = poleDist;
          for (let s = 0; s < pg.subMeshes.length; s++) {
            const sm = pg.subMeshes[s];
            sm.orbGroup.getWorldPosition(_galaxyPosTemp);
            const subDist = _galaxyPosTemp.distanceTo(_coreAnchor) + sm.baseRadius + 0.5;
            if (subDist > maxRadial) maxRadial = subDist;
          }
        }

        const { w, h, freeW, freeH } = getFreeViewportMetrics();
        const vFov = THREE.MathUtils.degToRad(baseFov);
        const tanHalfV = Math.tan(vFov * 0.5);
        const tanHalfH = tanHalfV * (w / h);
        const freeHalfV = Math.atan(tanHalfV * (freeH / h));
        const freeHalfH = Math.atan(tanHalfH * (freeW / w));
        const halfFov = Math.min(freeHalfV, freeHalfH);
        const fitDistance = THREE.MathUtils.clamp(
          (maxRadial / Math.max(0.14, Math.sin(halfFov))) * 1.14,
          16.5,
          5600
        );

        frameWorldTargetInFreeZone(
          _coreAnchor,
          _galaxyViewDir,
          fitDistance,
          _desiredCamPos,
          _desiredCamLook
        );
        startCameraGlide(_desiredCamPos, _desiredCamLook, 0.75);
      }

      scanPulseTimer = 1.0;
      setBeamColor((THEMES[themeKeyRef.current] || THEMES.white).hex);
    }

    function syncProgressVisuals(data: ProjectData, currentLang: LangCode) {
      const isLightScene =
        surfaceModeRef.current === 'editorial' || appearanceModeRef.current === 'day';
      poleGroups.forEach((pg) => {
        const pole = data.poles[pg.poleIdx];
        if (!pole) return;
        const doneRatio = computePoleProgressRatio(pole);
        pg.doneRatio = doneRatio;
        pg.isAdaptiveProject =
          data.workspaceProfile === 'projet' || Boolean(data.projectMeta);
        pg.orbShaderMat.uniforms.uIntensity.value = pg.isAdaptiveProject
          ? 1.65 + doneRatio * 0.95
          : 1.85 + doneRatio * 0.5;

        const baseRingBoost = doneRatio * 0.28;
        pg.ringMats.forEach((rMat, rIdx) => {
          rMat.opacity = isLightScene
            ? Math.min(0.88, (rIdx === 1 ? 0.48 : 0.24) + baseRingBoost)
            : Math.min(0.95, (rIdx === 1 ? 0.62 : 0.3) + baseRingBoost);
        });
        pg.ringPointsMat.opacity = isLightScene
          ? Math.min(0.9, 0.5 + baseRingBoost)
          : Math.min(0.98, 0.72 + baseRingBoost);

        if (pg.labelEl) {
          const localizedPoleName = getLocalizedNodeTitle(pole, currentLang);
          pg.labelEl.innerText =
            pg.isAdaptiveProject || doneRatio > 0
              ? `${localizedPoleName} · ${Math.round(doneRatio * 100)}%`
              : localizedPoleName;
        }

        pg.subMeshes.forEach((sm) => {
          const sub = resolveSubPathNode(pole.subSpheres, sm.subPath);
          if (!sub) return;
          sm.doneRatio = computeSubSphereCompletion(sub);
          sm.shaderMat.uniforms.uIntensity.value = 1.65 + sm.doneRatio * 0.75;
        });
      });
    }

    function resolveSubPathNode(
      list: SubSphere[] | undefined,
      path: number[]
    ): SubSphere | null {
      if (!list || path.length === 0) return null;
      let current: SubSphere | undefined;
      let cursor: SubSphere[] | undefined = list;
      for (let i = 0; i < path.length; i++) {
        current = cursor?.[path[i]];
        if (!current) return null;
        cursor = current.children;
      }
      return current ?? null;
    }

    sceneApiRef.current = {
      rebuildHierarchy,
      syncProgressVisuals,
      triggerScanPulse: (colorHex: number) => {
        scanPulseTimer = 1.6;
        setBeamColor(colorHex);
      },
      updateControlLabel: (currentLang: LangCode) => {
        labelItems.forEach((item) => {
          if (item.isControl) {
            item.el.innerText = translateKey(currentLang, 'scene.controlLabel');
          }
        });
      },
      applyTheme: applyThemeToScene,
      applyAppearance: applyAppearanceToScene,
      focusSelection: (sel: SelectionState) => {
        if (dive.active) return;
        computeDesiredCameraForSelection(sel);
        startCameraGlide(_desiredCamPos, _desiredCamLook, 0.65);
      },
      cancelDiveAndResetFov: () => {
        dive.active = false;
        setFlashVisual(0, 0.7);
      },
      centerOnCore: () => {
        dive.active = false;
        dive.triggeredDone = false;
        setFlashVisual(0, 0.7);
        computeControlCenterFrame(_desiredCamPos, _desiredCamLook);
        startCameraGlide(_desiredCamPos, _desiredCamLook, 0.7);
        scanPulseTimer = 1.0;
        setBeamColor((THEMES[themeKeyRef.current] || THEMES.white).hex);
      },
      centerOnGalaxy,
      setRenderingActive: (active: boolean) => {
        if (!active) {
          isPaused = true;
          cancelAnimationFrame(frameId);
          clearTimeout(frameId);
          frameId = 0;
          renderer.domElement.style.display = 'none';
        } else {
          renderer.domElement.style.display = 'block';
          if (isPaused && !disposed) {
            isPaused = false;
            timer.reset();
            onResize();
            tick();
          }
        }
      },
    };

    rebuildHierarchy(projectData, langRef.current, themeKeyRef.current);
    applyThemeToScene(themeKeyRef.current);
    applyAppearanceToScene(appearanceModeRef.current, surfaceModeRef.current);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let isUserOrbiting = false;
    let autoRotateCooldown = 0;
    let currentAutoRotateOmega = 0;
    let currentOrbitalSpeed = 0;
    let orbitalPhase = 0;
    const reducedMotionQuery =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    const onControlsStart = () => {
      isUserOrbiting = true;
      autoRotateCooldown = AUTO_ROTATE_RESUME_DELAY;
      currentAutoRotateOmega = 0;
      camGlide.active = false;
      dive.active = false;
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
    };
    const onControlsEnd = () => {
      isUserOrbiting = false;
      autoRotateCooldown = AUTO_ROTATE_RESUME_DELAY;
    };
    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('end', onControlsEnd);

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const pointerDownPos = { x: 0, y: 0, active: false };
    let lastHoverCheck = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (
        e.target !== renderer.domElement ||
        viewModeRef.current !== '3d' ||
        isWorkspaceOpenRef.current ||
        dive.active
      ) {
        pointerDownPos.active = false;
        return;
      }
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
      if (e.button === 0) {
        pointerDownPos.x = e.clientX;
        pointerDownPos.y = e.clientY;
        pointerDownPos.active = true;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDownPos.active) return;
      pointerDownPos.active = false;
      if (
        e.target !== renderer.domElement ||
        viewModeRef.current !== '3d' ||
        isWorkspaceOpenRef.current ||
        dive.active
      ) {
        return;
      }
      const distMoved = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (distMoved > 6) return;

      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes);
      if (hits.length > 0) {
        const d = hits[0].object.userData as {
          type: SelectionState['type'];
          poleIdx: number;
          subIdx: number;
          subPath?: number[];
        };
        if (d && d.type) {
          handleSphereInteraction(d.type, d.poleIdx, d.subIdx, d.subPath);
        }
      }
    };

    const starParallax = { targetX: 0, targetY: 0, currentX: 0, currentY: 0 };
    let starDriftYaw = 0;

    const onWindowMouseParallax = (e: PointerEvent) => {
      if (window.innerWidth <= 0 || window.innerHeight <= 0) return;
      starParallax.targetX = (e.clientX / window.innerWidth) * 2 - 1;
      starParallax.targetY = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener('pointermove', onWindowMouseParallax, { passive: true });

    const onPointerMove = (e: PointerEvent) => {
      if (
        e.target !== renderer.domElement ||
        viewModeRef.current !== '3d' ||
        isWorkspaceOpenRef.current ||
        dive.active
      ) {
        if (hoveredNodeKey !== null) {
          hoveredNodeKey = null;
          renderer.domElement.style.cursor = 'grab';
        }
        return;
      }
      const now = performance.now();
      if (now - lastHoverCheck < 40) return;
      lastHoverCheck = now;

      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes);
      if (hits.length > 0) {
        const d = hits[0].object.userData as {
          type: SelectionState['type'];
          poleIdx: number;
          subIdx: number;
          subPath?: number[];
        };
        if (d?.type === 'control') {
          hoveredNodeKey = 'control';
        } else if (d?.type === 'pole') {
          hoveredNodeKey = `pole:${d.poleIdx}`;
        } else if (d?.type === 'sub') {
          const path = d.subPath && d.subPath.length > 0 ? d.subPath : [d.subIdx];
          hoveredNodeKey = `sub:${d.poleIdx}:${path.join('.')}`;
        }
        renderer.domElement.style.cursor = 'pointer';
      } else {
        hoveredNodeKey = null;
        renderer.domElement.style.cursor = 'grab';
      }
    };

    // Free keyboard navigation: Z/Q/S/D, W/A/S/D, Arrow keys, Space (up), Shift (down)
    const pressedKeys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        viewModeRef.current !== '3d' ||
        isWorkspaceOpenRef.current ||
        dive.active ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        isTypingInField(e.target)
      ) {
        return;
      }
      const code = e.code;
      const isNavKey =
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'KeyZ' ||
        code === 'KeyQ' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'Space';
      if (!isNavKey) return;

      if (code === 'Space') {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== renderer.domElement &&
          (active.tagName === 'BUTTON' || active.tagName === 'A')
        ) {
          return;
        }
        e.preventDefault();
      } else if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }

      pressedKeys.add(code);
      camGlide.active = false;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.code);
    };

    const clearKeys = () => {
      pressedKeys.clear();
      pointerDownPos.active = false;
    };

    const onResize = () => {
      if (viewModeRef.current !== '3d') return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      const nextPr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
      renderer.setPixelRatio(nextPr);
      twinkleMat.uniforms.uPixelRatio.value = nextPr;
      for (let i = 0; i < labelItems.length; i++) {
        labelItems[i].cachedW = undefined;
        labelItems[i].cachedH = undefined;
      }
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', clearKeys);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    window.addEventListener('resize', onResize);

    const timer = new THREE.Timer();
    timer.connect(document);
    let frameId = 0;
    let disposed = false;
    let isPaused = viewModeRef.current !== '3d';

    // Screen-space collision rectangles & reused sort buffer for zero-GC 60fps label projection
    const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const sortedLabels: LabelEntry[] = [];

    function hideLabel(item: LabelEntry) {
      if (item.lastOpacity !== '0') {
        item.el.style.opacity = '0';
        item.lastOpacity = '0';
      }
      if (item.lastPe !== 'none') {
        item.el.style.pointerEvents = 'none';
        item.lastPe = 'none';
      }
    }

    function updateProjectedLabels() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const rightReserve =
        typeof inspectorReservePxRef.current === 'number'
          ? inspectorReservePxRef.current === 0
            ? 12
            : inspectorReservePxRef.current + 12
          : w < 1280
            ? 375
            : w < 1536
              ? 415
              : 455;
      const sel = selectionRef.current;
      const selectedKey = getSelectionNodeKey(sel);
      const activeHoverKey = hoveredDomLabelKey || hoveredNodeKey;
      const camDistToTarget = camera.position.distanceTo(controls.target);
      placedBoxes.length = 0;

      // Reuse array to avoid per-frame allocations & sort once by priority
      sortedLabels.length = labelItems.length;
      for (let i = 0; i < labelItems.length; i++) {
        sortedLabels[i] = labelItems[i];
      }
      sortedLabels.sort((a, b) => {
        const aPri =
          a.nodeKey === activeHoverKey || a.nodeKey === selectedKey
            ? 0
            : a.isControl
              ? 1
              : (a.depth ?? 0) === 0
                ? 2
                : 3 + (a.depth ?? 1);
        const bPri =
          b.nodeKey === activeHoverKey || b.nodeKey === selectedKey
            ? 0
            : b.isControl
              ? 1
              : (b.depth ?? 0) === 0
                ? 2
                : 3 + (b.depth ?? 1);
        return aPri - bPri;
      });

      // Measure uncached label sizes ONCE before writing styles (eliminates per-frame layout thrashing)
      for (let i = 0; i < sortedLabels.length; i++) {
        const item = sortedLabels[i];
        if (item.cachedW === undefined) {
          item.cachedW = item.el.offsetWidth || (item.isControl ? 112 : (item.depth ?? 0) === 0 ? 118 : 94);
          item.cachedH = item.el.offsetHeight || 22;
        }
      }

      for (let i = 0; i < sortedLabels.length; i++) {
        const item = sortedLabels[i];
        const depth = item.depth ?? 0;
        const isHighlighted =
          item.nodeKey === activeHoverKey || item.nodeKey === selectedKey;

        item.obj.getWorldPosition(_tempLabelV);
        const nodeDist = _tempLabelV.distanceTo(camera.position);
        const effectiveDist = Math.max(camDistToTarget, nodeDist);

        // Close-range nested moon declutter
        if (
          !isHighlighted &&
          depth >= 2 &&
          camDistToTarget > 12 &&
          sel.poleIdx !== item.poleIdx
        ) {
          hideLabel(item);
          continue;
        }

        // Far-zoom LOD: progressively hide sub-sphere labels when distance > 400
        let lodAlpha = 1;
        if (depth >= 1 && !isHighlighted) {
          if (effectiveDist > 400) {
            if (depth >= 2) {
              lodAlpha = 0;
            } else {
              lodAlpha = Math.max(0, 1 - (effectiveDist - 400) / 140);
            }
          }
        }

        if (lodAlpha <= 0.03) {
          hideLabel(item);
          continue;
        }

        _tempLabelV.y += item.offsetY;
        _tempLabelV.project(camera);
        const x = (_tempLabelV.x * 0.5 + 0.5) * w;
        const y = (-(_tempLabelV.y * 0.5) + 0.5) * h;

        if (
          dive.active ||
          x > w - rightReserve ||
          x < 24 ||
          y < 74 ||
          y > h - 78 ||
          _tempLabelV.z > 1 ||
          _tempLabelV.z < -1
        ) {
          hideLabel(item);
          continue;
        }

        const measuredW = item.cachedW || 100;
        const measuredH = item.cachedH || 22;
        const padX = item.isControl ? 10 : 6;
        const padY = item.isControl ? 8 : 5;
        const x1 = x - measuredW * 0.5 - padX;
        const x2 = x + measuredW * 0.5 + padX;
        const y1 = y - measuredH * 0.5 - padY;
        const y2 = y + measuredH * 0.5 + padY;

        if (!isHighlighted && !item.isControl) {
          let overlaps = false;
          for (let b = 0; b < placedBoxes.length; b++) {
            const pb = placedBoxes[b];
            if (x1 < pb.x2 && x2 > pb.x1 && y1 < pb.y2 && y2 > pb.y1) {
              overlaps = true;
              break;
            }
          }
          if (overlaps) {
            hideLabel(item);
            continue;
          }
        }
        placedBoxes.push({ x1, y1, x2, y2 });

        const opStr = lodAlpha >= 0.99 ? '1' : lodAlpha.toFixed(2);
        if (item.lastOpacity !== opStr) {
          item.el.style.opacity = opStr;
          item.lastOpacity = opStr;
        }
        const peStr = lodAlpha > 0.25 ? 'auto' : 'none';
        if (item.lastPe !== peStr) {
          item.el.style.pointerEvents = peStr;
          item.lastPe = peStr;
        }
        const rx = Math.round(x);
        const ry = Math.round(y);
        if (item.lastX !== rx || item.lastY !== ry) {
          item.el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
          item.lastX = rx;
          item.lastY = ry;
        }
      }
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick(timestamp?: number) {
      if (disposed || isPaused || viewModeRef.current !== '3d') {
        frameId = 0;
        return;
      }
      timer.update(timestamp);
      const dt = Math.min(timer.getDelta(), 0.05);
      const elapsed = timer.getElapsed();
      const sel = selectionRef.current;

      // Apply free keyboard flight (W/A/S/D, Z/Q/S/D, Arrow keys, Space/Shift)
      if (!dive.active && pressedKeys.size > 0) {
        const forwardInput =
          (pressedKeys.has('KeyW') || pressedKeys.has('KeyZ') || pressedKeys.has('ArrowUp') ? 1 : 0) -
          (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown') ? 1 : 0);
        const strafeInput =
          (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight') ? 1 : 0) -
          (pressedKeys.has('KeyA') || pressedKeys.has('KeyQ') || pressedKeys.has('ArrowLeft') ? 1 : 0);
        const verticalInput =
          (pressedKeys.has('Space') ? 1 : 0) -
          (pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight') ? 1 : 0);

        if (forwardInput !== 0 || strafeInput !== 0 || verticalInput !== 0) {
          camGlide.active = false;
          const camDist = camera.position.distanceTo(controls.target);
          const speed = Math.max(8, Math.min(1800, camDist * 0.9)) * dt;
          camera.getWorldDirection(_camForward);
          _camRight.crossVectors(_camForward, camera.up).normalize();
          _moveVec
            .set(0, 0, 0)
            .addScaledVector(_camForward, forwardInput)
            .addScaledVector(_camRight, strafeInput)
            .addScaledVector(camera.up, verticalInput);
          if (_moveVec.lengthSq() > 0.0001) {
            _moveVec.normalize().multiplyScalar(speed);
            camera.position.add(_moveVec);
            controls.target.add(_moveVec);
          }
        }
      }

      centralAtomOrbits.rotation.y += dt * 0.12;
      centralAtomOrbits.rotation.z -= dt * 0.06;

      // 3-layer starfield drift + smooth mouse-move parallax inertia (lerp)
      const pLerp = 1 - Math.exp(-3.4 * dt);
      starParallax.currentX += (starParallax.targetX - starParallax.currentX) * pLerp;
      starParallax.currentY += (starParallax.targetY - starParallax.currentY) * pLerp;
      starDriftYaw += dt * 0.0035;

      dustStars.rotation.y = starDriftYaw * 0.8 + starParallax.currentX * 0.016;
      dustStars.rotation.x = starParallax.currentY * 0.012;
      mediumStars.rotation.y = starDriftYaw * 1.25 + starParallax.currentX * 0.032;
      mediumStars.rotation.x = starParallax.currentY * 0.024;
      twinkleStars.rotation.y = starDriftYaw * 1.65 + starParallax.currentX * 0.056;
      twinkleStars.rotation.x = starParallax.currentY * 0.04;
      twinkleMat.uniforms.uTime.value = elapsed;

      controlOrb.shaderMat.uniforms.uIntensity.value = 2.0 + Math.sin(elapsed * 2.4) * 0.25;

      _targetLocalPos.set(0, 0, 0);
      controlOrb.group.getWorldPosition(_targetWorldPos);
      _hoverOffset.set(0, 2.2, 0.75);

      const camDistToTarget = camera.position.distanceTo(controls.target);
      const starBoost = camDistToTarget > 60 ? Math.min(26, (camDistToTarget - 60) * 0.022) : 0;
      const coreGlowScale = 0.68 * (5.2 + starBoost);
      controlOrb.glowSprite.scale.set(coreGlowScale, coreGlowScale, 1);

      const activeSubPath = resolveSubPath(sel);
      const activeSubKey =
        sel.type === 'sub' && activeSubPath.length > 0
          ? `${sel.poleIdx}:${activeSubPath.join('.')}`
          : '';

      const prefersReducedMotion = Boolean(reducedMotionQuery?.matches);
      const allowOrbitalDrift =
        autoRotateEnabledRef.current &&
        !prefersReducedMotion &&
        !isUserOrbiting &&
        !dive.active &&
        !camGlide.active &&
        pressedKeys.size === 0 &&
        !hoveredNodeKey &&
        !hoveredDomLabelKey &&
        !isWorkspaceOpenRef.current &&
        sel.type === 'control';
      const targetOrbitalSpeed = allowOrbitalDrift
        ? autoRotateSpeedRef.current
        : 0;
      currentOrbitalSpeed = THREE.MathUtils.damp(
        currentOrbitalSpeed,
        targetOrbitalSpeed,
        3.8,
        dt
      );
      orbitalPhase += dt * currentOrbitalSpeed;

      for (let pIdx = 0; pIdx < poleGroups.length; pIdx++) {
        const pg = poleGroups[pIdx];
        pg.planetaryRings.rotation.z -= dt * (0.32 + pg.doneRatio * 0.22);

        // Gentle Keplerian orbital drift when overview is alive
        if (currentOrbitalSpeed > 0.0005) {
          const a = pg.baseAngle + orbitalPhase * pg.orbitSpeed;
          const ox = Math.cos(a) * pg.orbitRX;
          let oy = pg.orbitRY;
          let oz = 0;
          if (!pg.useSpiral) {
            oy = Math.sin(a) * pg.orbitRY;
            oz = Math.sin(a * 2) * pg.orbitRZ;
          } else {
            oz = Math.sin(a) * pg.orbitRZ;
            oy = pg.orbitRY + Math.sin(a * 1.5 + pg.poleIdx) * 0.35;
          }
          pg.group.position.set(ox, oy, oz);

          const hlArr = pg.highwayLineAttr.array as Float32Array;
          hlArr[3] = ox;
          hlArr[4] = oy;
          hlArr[5] = oz;
          pg.highwayLineAttr.needsUpdate = true;

          const hpArr = pg.highwayPointsAttr.array as Float32Array;
          const hMeta = pg.highwayMeta;
          for (let h = 0; h < hMeta.length / 4; h++) {
            const base = h * 4;
            const t = hMeta[base];
            hpArr[h * 3] = ox * t + hMeta[base + 1];
            hpArr[h * 3 + 1] = oy * t + hMeta[base + 2];
            hpArr[h * 3 + 2] = oz * t + hMeta[base + 3];
          }
          pg.highwayPointsAttr.needsUpdate = true;
        }

        const isPoleActive = sel.poleIdx === pIdx;
        const progressScaleBoost = 1 + pg.doneRatio * 0.18;
        const pScale = (isPoleActive ? 1.42 : 1.0) * progressScaleBoost;
        _scaleVec.set(pScale, pScale, pScale);
        pg.poleOrbGroup.scale.lerp(_scaleVec, 1 - Math.exp(-5 * dt));

        // Keep distant planets shining brightly as navigable stars when zoomed out far
        const poleGlowScale =
          pg.baseRadius * (5.2 + pg.doneRatio * 1.2 + starBoost);
        pg.orbGlowSprite.scale.set(poleGlowScale, poleGlowScale, 1);

        const rScale = (isPoleActive ? 1.35 : 0.85) * (1 + pg.doneRatio * 0.14);
        _scaleVec.set(rScale, rScale, 1);
        pg.planetaryRings.scale.lerp(_scaleVec, 1 - Math.exp(-5 * dt));

        if (sel.type === 'pole' && sel.poleIdx === pIdx) {
          _targetLocalPos.copy(pg.group.position);
          pg.group.getWorldPosition(_targetWorldPos);
          _hoverOffset.set(0, 1.5, 0.9);
        }

        for (let sIdx = 0; sIdx < pg.subMeshes.length; sIdx++) {
          const sm = pg.subMeshes[sIdx];
          if (currentOrbitalSpeed > 0.0005) {
            const sa = sm.baseAngle + orbitalPhase * sm.orbitSpeed;
            const sx = Math.cos(sa) * sm.orbitR;
            const sy = Math.sin(sa) * sm.orbitR * 0.72;
            const sz = Math.sin(sa * 1.4) * sm.orbitR * 0.34;
            sm.orbGroup.position.set(sx, sy, sz);
            const cArr = sm.connectorAttr.array as Float32Array;
            cArr[3] = sx;
            cArr[4] = sy;
            cArr[5] = sz;
            sm.connectorAttr.needsUpdate = true;
          }

          const isSubSelected =
            sel.type === 'sub' && sm.pathKey === activeSubKey;
          const sScale = (isSubSelected ? 1.65 : 1.0) * (1 + sm.doneRatio * 0.16);
          _scaleVec.set(sScale, sScale, sScale);
          sm.orbGroup.scale.lerp(_scaleVec, 1 - Math.exp(-6 * dt));

          const subGlowScale =
            sm.baseRadius * (5.2 + sm.doneRatio * 0.9 + starBoost * 0.45);
          sm.glowSprite.scale.set(subGlowScale, subGlowScale, 1);

          if (isSubSelected) {
            sm.orbGroup.getWorldPosition(_targetWorldPos);
            _targetLocalPos.copy(_targetWorldPos);
            universe.worldToLocal(_targetLocalPos);
            const isDeep = sm.subPath.length >= 2;
            _hoverOffset.set(0, isDeep ? 0.65 : 0.95, isDeep ? 0.55 : 0.75);
          }
        }
      }

      // Update Gravitational Edges (curved Bezier filaments + traveling data pulses)
      for (let eIdx = 0; eIdx < edgeVisuals.length; eIdx++) {
        const ev = edgeVisuals[eIdx];
        const objA = nodeObjById.get(ev.fromId);
        const objB = nodeObjById.get(ev.toId);
        if (!objA || !objB) continue;

        objA.getWorldPosition(_edgeA);
        objB.getWorldPosition(_edgeB);
        universe.worldToLocal(_edgeA);
        universe.worldToLocal(_edgeB);

        const dist = _edgeA.distanceTo(_edgeB);
        _edgeMid.addVectors(_edgeA, _edgeB).multiplyScalar(0.5);
        _edgeMid.y += Math.max(0.45, dist * 0.22);
        _edgeMid.z += Math.sin(elapsed * 0.6 + eIdx) * 0.15;

        const lArr = ev.lineAttr.array as Float32Array;
        for (let i = 0; i <= EDGE_SEGMENTS; i++) {
          const t = i / EDGE_SEGMENTS;
          const inv = 1 - t;
          const w0 = inv * inv;
          const w1 = 2 * inv * t;
          const w2 = t * t;
          _edgePt.set(
            w0 * _edgeA.x + w1 * _edgeMid.x + w2 * _edgeB.x,
            w0 * _edgeA.y + w1 * _edgeMid.y + w2 * _edgeB.y,
            w0 * _edgeA.z + w1 * _edgeMid.z + w2 * _edgeB.z
          );
          const base = i * 3;
          lArr[base] = _edgePt.x;
          lArr[base + 1] = _edgePt.y;
          lArr[base + 2] = _edgePt.z;
        }
        ev.lineAttr.needsUpdate = true;

        const pArr = ev.pulseAttr.array as Float32Array;
        for (let p = 0; p < EDGE_PULSE_COUNT; p++) {
          const t = (elapsed * ev.speed + p / EDGE_PULSE_COUNT) % 1;
          const inv = 1 - t;
          const w0 = inv * inv;
          const w1 = 2 * inv * t;
          const w2 = t * t;
          const base = p * 3;
          pArr[base] = w0 * _edgeA.x + w1 * _edgeMid.x + w2 * _edgeB.x;
          pArr[base + 1] = w0 * _edgeA.y + w1 * _edgeMid.y + w2 * _edgeB.y;
          pArr[base + 2] = w0 * _edgeA.z + w1 * _edgeMid.z + w2 * _edgeB.z;
        }
        ev.pulseAttr.needsUpdate = true;
      }

      if (dive.active) {
        currentAutoRotateOmega = 0;
        autoRotateCooldown = AUTO_ROTATE_RESUME_DELAY;
        dive.elapsed += dt;
        const u = Math.min(1, dive.elapsed / dive.duration);
        const accelEase = u * u * u;

        const targetObj =
          dive.type === 'sub'
            ? subNodeByKey.get(`${dive.poleIdx}:${dive.subPath.join('.')}`) ||
              poleGroups[dive.poleIdx]?.subMeshes[dive.subIdx]?.orbGroup
            : poleGroups[dive.poleIdx]?.poleOrbGroup;

        if (targetObj) {
          targetObj.getWorldPosition(_diveTargetWorld);
          _diveDir.copy(_diveStartPos).sub(_diveTargetWorld);
          if (_diveDir.lengthSq() < 0.0001) {
            _diveDir.set(0, 0, 1);
          } else {
            _diveDir.normalize();
          }
          _diveEndPos.copy(_diveTargetWorld).addScaledVector(_diveDir, 0.35);
          camera.position.lerpVectors(_diveStartPos, _diveEndPos, accelEase);
          controls.target.lerpVectors(
            _diveStartLook,
            _diveTargetWorld,
            Math.min(1, u * 1.45)
          );
          camera.lookAt(controls.target);

          const targetFov = baseFov + 14 * accelEase;
          if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov = targetFov;
            camera.updateProjectionMatrix();
          }

          const flashOpacity = u < 0.35 ? 0 : Math.min(0.92, ((u - 0.35) / 0.65) * 0.92);
          const flashScale = 0.7 + u * 0.75;
          setFlashVisual(flashOpacity, flashScale);
        }

        if (u >= 1 && !dive.triggeredDone) {
          dive.triggeredDone = true;
          dive.active = false;
          setFlashVisual(0, 0.7);
          camera.fov = baseFov;
          camera.updateProjectionMatrix();
          onSphereOpenRef.current(
            dive.type,
            dive.poleIdx,
            dive.subIdx,
            dive.subPath
          );
        }
      } else if (camGlide.active) {
        currentAutoRotateOmega = 0;
        autoRotateCooldown = AUTO_ROTATE_RESUME_DELAY;
        camGlide.elapsed += dt;
        const u = Math.min(1, camGlide.elapsed / camGlide.duration);
        const ease = 1 - Math.pow(1 - u, 3);

        camera.position.lerpVectors(camGlide.startPos, camGlide.targetPos, ease);
        controls.target.lerpVectors(camGlide.startLook, camGlide.targetLook, ease);

        const targetFov = THREE.MathUtils.lerp(camGlide.startFov, camGlide.targetFov, ease);
        if (Math.abs(camera.fov - targetFov) > 0.02) {
          camera.fov = targetFov;
          camera.updateProjectionMatrix();
        }
        controls.update();

        if (u >= 1) {
          camGlide.active = false;
          camera.position.copy(camGlide.targetPos);
          controls.target.copy(camGlide.targetLook);
          camera.fov = camGlide.targetFov;
          camera.updateProjectionMatrix();
          controls.update();
        }
      } else {
        if (Math.abs(camera.fov - baseFov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, baseFov, 6, dt);
          camera.updateProjectionMatrix();
        }
        if (pressedKeys.size > 0) {
          autoRotateCooldown = AUTO_ROTATE_RESUME_DELAY;
        } else if (autoRotateCooldown > 0 && !isUserOrbiting) {
          autoRotateCooldown = Math.max(0, autoRotateCooldown - dt);
        }
        const canAutoRotate =
          autoRotateEnabledRef.current &&
          !isUserOrbiting &&
          autoRotateCooldown <= 0 &&
          pressedKeys.size === 0 &&
          !isWorkspaceOpenRef.current;
        const targetOmega = canAutoRotate
          ? autoRotateSpeedRef.current * AUTO_ROTATE_BASE_RAD_PER_SEC
          : 0;
        currentAutoRotateOmega = THREE.MathUtils.damp(
          currentAutoRotateOmega,
          targetOmega,
          isUserOrbiting ? 12 : 4.5,
          dt
        );
        if (Math.abs(currentAutoRotateOmega) > 0.0004) {
          _autoRotOffset.copy(camera.position).sub(controls.target);
          _autoRotOffset.applyAxisAngle(_autoRotAxis, currentAutoRotateOmega * dt);
          camera.position.copy(controls.target).add(_autoRotOffset);
        }
        controls.update();
      }

      // Keep sky dome centered on camera so horizon stays crisp at any position/zoom
      skyDome.position.copy(camera.position);

      robotSystem.update({
        dt,
        elapsed,
        targetLocalPos: _targetLocalPos,
        targetWorldPos: _targetWorldPos,
        hoverOffset: _hoverOffset,
        scanPulseActive: scanPulseTimer > 0,
        effectsEnabled: effectsEnabledRef.current,
        isAiActive: isAiActiveRef.current,
      });

      reticleGroup.position.lerp(_targetLocalPos, 1 - Math.exp(-10 * dt));
      robotSystem.root.getWorldPosition(_robotWorldPos);
      reticleGroup.lookAt(_robotWorldPos);
      retOuter.rotation.z += dt * 1.5;

      if (scanPulseTimer > 0) {
        scanPulseTimer -= dt;
        if (scanPulseTimer <= 0) {
          scanPulseTimer = 0;
          const th = THEMES[themeKeyRef.current] || THEMES.white;
          setBeamColor(th.hex);
        }
      }

      if (viewModeRef.current === '3d' && !isWorkspaceOpenRef.current) {
        updateProjectedLabels();
      }
      renderer.render(scene, camera);

      if (!disposed && !isPaused && viewModeRef.current === '3d') {
        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      } else {
        frameId = 0;
      }
    }

    if (!isPaused) {
      tick();
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      timer.disconnect();
      timer.dispose();
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('end', onControlsEnd);
      controls.dispose();
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', clearKeys);
      window.removeEventListener('pointermove', onWindowMouseParallax);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      labelItems.forEach((item) => {
        item.el.onclick = null;
        item.el.onmouseenter = null;
        item.el.onmouseleave = null;
        item.el.remove();
      });
      labelItems = [];
      poleGroups = [];
      edgeVisuals = [];
      allOrbMaterials.length = 0;
      subNodeByKey.clear();
      nodeObjById.clear();
      interactiveMeshes = [];

      robotSystem.dispose();
      disposeObjectTree(scene);
      envTarget.dispose();
      nebTex.dispose();
      starTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) {
        mount.removeChild(renderer.domElement);
      }
      sceneApiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneApiRef.current?.rebuildHierarchy(projectData, lang, themeKeyRef.current);
    sceneApiRef.current?.syncProgressVisuals(projectData, lang);
  }, [projectData, lang]);

  useEffect(() => {
    sceneApiRef.current?.updateControlLabel(lang);
  }, [lang]);

  useEffect(() => {
    sceneApiRef.current?.applyTheme(themeKey);
  }, [themeKey]);

  useEffect(() => {
    sceneApiRef.current?.applyAppearance(appearanceMode, surfaceMode);
  }, [appearanceMode, surfaceMode]);

  useEffect(() => {
    if (!didMountFocusRef.current) {
      didMountFocusRef.current = true;
      return;
    }
    if (!isWorkspaceOpen) {
      sceneApiRef.current?.focusSelection(selection);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection.type, selection.poleIdx, selection.subIdx, selection.subPath?.join('.')]);

  useEffect(() => {
    if (!isWorkspaceOpen) {
      sceneApiRef.current?.cancelDiveAndResetFov();
    }
  }, [isWorkspaceOpen]);

  useEffect(() => {
    sceneApiRef.current?.setRenderingActive(viewMode === '3d');
  }, [viewMode]);

  useEffect(() => {
    if (scanPulseSignal) {
      sceneApiRef.current?.triggerScanPulse(scanPulseSignal.colorHex);
    }
  }, [scanPulseSignal]);

  useEffect(() => {
    if (centerSignal > 0) {
      sceneApiRef.current?.centerOnCore();
    }
  }, [centerSignal]);

  useEffect(() => {
    if (galaxyFitSignal > 0) {
      sceneApiRef.current?.centerOnGalaxy();
    }
  }, [galaxyFitSignal]);

  if (webglFallback) {
    return (
      <div className="maestro-surface-canvas fixed inset-0 flex items-center justify-center pointer-events-none">
        <div className="text-center max-w-md px-6 text-[#94A3B8] text-xs">
          {translateKey(lang, 'scene.webglSuspended')}
        </div>
      </div>
    );
  }

  return (
    <>
      <div
        ref={mountRef}
        className={`fixed inset-0 transition-opacity duration-300 ${
          viewMode !== '3d'
            ? 'hidden pointer-events-none'
            : !isWorkspaceOpen
              ? 'opacity-100 pointer-events-auto cursor-grab active:cursor-grabbing'
              : 'opacity-15 pointer-events-none'
        }`}
      />
      <div
        ref={labelsRef}
        className={`fixed inset-0 pointer-events-none z-[5] overflow-hidden ${
          viewMode === '3d' && !isWorkspaceOpen ? 'block' : 'hidden'
        }`}
      />
      {/* Radial luminous immersion overlay for 650ms POV dive */}
      <div
        ref={flashRef}
        aria-hidden="true"
        style={{
          opacity: 0,
          transform: 'scale(0.7)',
          background: `radial-gradient(circle at center, rgba(255,255,255,0.95) 0%, ${THEMES[themeKey].flashRgba} 38%, rgba(7,8,13,0.92) 85%)`,
          transition: 'opacity 140ms ease-out',
        }}
        className="fixed inset-0 z-20 pointer-events-none"
      />
      {/* Compact theme-aware 3D Globe Auto-Rotation Toggle & Speed Slider (no backdrop-blur over WebGL) */}
      {viewMode === '3d' && !isWorkspaceOpen && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`fixed bottom-[80px] z-20 flex items-center gap-2 rounded-2xl border px-2 py-1.5 shadow-lg pointer-events-auto ${
            typeof inspectorReservePx === 'number'
              ? ''
              : 'right-4 md:right-[386px] xl:right-[426px] 2xl:right-[456px]'
          }`}
          style={{
            backgroundColor: 'var(--surface-card)',
            borderColor: 'var(--surface-border)',
            color: 'var(--text-primary)',
            right:
              typeof inspectorReservePx === 'number'
                ? `${inspectorReservePx + 16}px`
                : undefined,
          }}
        >
          <button
            type="button"
            aria-pressed={autoRotatePref.enabled}
            aria-label={translateKey(
              lang,
              autoRotatePref.enabled ? 'scene.autoRotateOff' : 'scene.autoRotateOn'
            )}
            title={translateKey(
              lang,
              autoRotatePref.enabled ? 'scene.autoRotateOff' : 'scene.autoRotateOn'
            )}
            onClick={() =>
              updateAutoRotatePref({ enabled: !autoRotatePref.enabled })
            }
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
              autoRotatePref.enabled ? 'theme-pill-active' : ''
            }`}
            style={
              autoRotatePref.enabled
                ? undefined
                : {
                    backgroundColor: 'var(--surface-canvas)',
                    borderColor: 'var(--surface-border)',
                    color: 'var(--text-secondary)',
                  }
            }
          >
            {autoRotatePref.enabled ? (
              <Pause className="w-3 h-3 shrink-0" />
            ) : (
              <Play className="w-3 h-3 shrink-0" />
            )}
            <span className="hidden sm:inline font-mono-tabular">
              {translateKey(lang, 'scene.autoRotateLabel')}
            </span>
          </button>

          <div className="flex items-center gap-1.5 pr-1">
            <input
              type="range"
              min={0.1}
              max={3.0}
              step={0.1}
              value={autoRotatePref.speed}
              aria-label={translateKey(lang, 'scene.autoRotateSpeed')}
              onChange={(e) =>
                updateAutoRotatePref({ speed: parseFloat(e.target.value) })
              }
              className="w-16 sm:w-20 h-1.5 rounded-full cursor-pointer"
              style={{
                accentColor: 'var(--theme-main)',
              }}
            />
            <span
              className="font-mono-tabular text-[10px] font-semibold w-7 text-right shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              {autoRotatePref.speed.toFixed(1)}x
            </span>
          </div>

          {onToggleAppearance && (() => {
            const nextLabelKey =
              appearancePreference === 'auto'
                ? 'appearance.switchToNight'
                : appearancePreference === 'night'
                  ? 'appearance.switchToSunset'
                  : appearancePreference === 'sunset'
                    ? 'appearance.switchToDay'
                    : 'appearance.switchToAuto';
            const currentBadgeText =
              appearancePreference === 'auto'
                ? translateKey(lang, 'appearance.autoShort')
                : appearanceMode === 'day'
                  ? translateKey(lang, 'appearance.dayShort')
                  : appearanceMode === 'sunset'
                    ? translateKey(lang, 'appearance.sunsetShort')
                    : translateKey(lang, 'appearance.nightShort');
            const nextTooltip = translateKey(lang, nextLabelKey);
            return (
              <>
                <span
                  aria-hidden="true"
                  className="h-4 w-px shrink-0"
                  style={{ backgroundColor: 'var(--surface-border)' }}
                />
                <button
                  type="button"
                  onClick={onToggleAppearance}
                  aria-label={nextTooltip}
                  title={nextTooltip}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--surface-canvas)',
                    borderColor: 'var(--surface-border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {appearanceMode === 'day' ? (
                    <MaestroThemeDayIcon size={13} className="theme-accent-text shrink-0" />
                  ) : appearanceMode === 'sunset' ? (
                    <MaestroThemeSunsetIcon size={13} className="theme-accent-text shrink-0" />
                  ) : (
                    <MaestroThemeNightIcon size={13} className="theme-accent-text shrink-0" />
                  )}
                  <span className="hidden sm:inline font-mono-tabular max-w-[116px] truncate">
                    {currentBadgeText}
                  </span>
                </button>
              </>
            );
          })()}
        </div>
      )}
    </>
  );
}
