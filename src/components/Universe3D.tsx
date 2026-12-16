import { useEffect, useRef, useState } from 'react';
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
import { THEMES, type AppThemeKey, type AppearanceMode } from '../utils/themes';
import { createMaestroRobot } from '../utils/robotBuilder';
import { resolveSubPath } from '../utils/spatialGraph';

interface Universe3DProps {
  projectData: ProjectData;
  selection: SelectionState;
  viewMode: ViewMode;
  lang: LangCode;
  themeKey: AppThemeKey;
  appearanceMode?: AppearanceMode;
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
}

interface LabelEntry {
  el: HTMLButtonElement;
  obj: THREE.Object3D;
  offsetY: number;
  nodeKey: string;
  isControl?: boolean;
  depth?: number;
  poleIdx?: number;
}

interface SubMeshEntry {
  orbGroup: THREE.Group;
  glowSprite: THREE.Sprite;
  baseRadius: number;
  pathKey: string;
  subPath: number[];
}

interface PoleGroupEntry {
  group: THREE.Group;
  highway: THREE.Group;
  poleOrbGroup: THREE.Group;
  planetaryRings: THREE.Group;
  isNeutralThemeBound: boolean;
  orbShaderMat: THREE.ShaderMaterial;
  orbGlowSprite: THREE.Sprite;
  baseRadius: number;
  accentRingMat: THREE.MeshBasicMaterial | null;
  subMeshes: SubMeshEntry[];
}

interface EdgeVisualEntry {
  fromId: string;
  toId: string;
  kind: SpatialEdgeKind;
  line: THREE.Line;
  lineAttr: THREE.BufferAttribute;
  pulses: THREE.Points;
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
const _camOffsetPole = new THREE.Vector3(0.8, 1.0, 6.2);
const _camLookPole = new THREE.Vector3(0.85, 0, 0);
const _camOffsetSub = new THREE.Vector3(0.7, 0.75, 5.2);
const _camLookSub = new THREE.Vector3(0.75, 0, 0);
const _camOffsetDeepSub = new THREE.Vector3(0.45, 0.48, 3.3);
const _camLookDeepSub = new THREE.Vector3(0.45, 0, 0);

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
  povEnabled,
  effectsEnabled = true,
  isAiActive = false,
  isWorkspaceOpen,
  scanPulseSignal,
  centerSignal = 0,
  galaxyFitSignal = 0,
  onSelect,
  onSphereOpen,
}: Universe3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelsRef = useRef<HTMLDivElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const [webglFallback, setWebglFallback] = useState(false);

  const selectionRef = useRef(selection);
  const viewModeRef = useRef(viewMode);
  const langRef = useRef(lang);
  const themeKeyRef = useRef<AppThemeKey>(themeKey);
  const appearanceModeRef = useRef<AppearanceMode>(appearanceMode);
  const povEnabledRef = useRef(povEnabled);
  const effectsEnabledRef = useRef(effectsEnabled);
  const isAiActiveRef = useRef(isAiActive);
  const isWorkspaceOpenRef = useRef(isWorkspaceOpen);
  const onSelectRef = useRef(onSelect);
  const onSphereOpenRef = useRef(onSphereOpen);
  const didMountFocusRef = useRef(false);

  selectionRef.current = selection;
  viewModeRef.current = viewMode;
  langRef.current = lang;
  themeKeyRef.current = themeKey;
  appearanceModeRef.current = appearanceMode;
  povEnabledRef.current = povEnabled;
  effectsEnabledRef.current = effectsEnabled;
  isAiActiveRef.current = isAiActive;
  isWorkspaceOpenRef.current = isWorkspaceOpen;
  onSelectRef.current = onSelect;
  onSphereOpenRef.current = onSphereOpen;

  const sceneApiRef = useRef<{
    rebuildHierarchy: (data: ProjectData, currentLang: LangCode, activeTheme: AppThemeKey) => void;
    triggerScanPulse: (colorHex: number) => void;
    updateControlLabel: (currentLang: LangCode) => void;
    applyTheme: (activeTheme: AppThemeKey) => void;
    applyAppearance: (mode: AppearanceMode) => void;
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
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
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

    // Procedural Galactic Black-Silver / Deep Indigo Nebula & Star Textures
    const nebCanvas = document.createElement('canvas');
    nebCanvas.width = 256;
    nebCanvas.height = 256;
    const nCtx = nebCanvas.getContext('2d')!;
    const nGrad = nCtx.createRadialGradient(128, 128, 6, 128, 128, 124);
    nGrad.addColorStop(0, 'rgba(176, 198, 240, 0.11)');
    nGrad.addColorStop(0.45, 'rgba(72, 92, 152, 0.04)');
    nGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    nCtx.fillStyle = nGrad;
    nCtx.fillRect(0, 0, 256, 256);
    const nebTex = new THREE.CanvasTexture(nebCanvas);
    nebTex.colorSpace = THREE.SRGBColorSpace;

    const nebulaSprites: Array<{ sprite: THREE.Sprite; baseOpacity: number }> = [];
    for (let i = 0; i < 20; i++) {
      const baseOpacity = 0.18 + Math.random() * 0.18;
      const spriteMat = new THREE.SpriteMaterial({
        map: nebTex,
        transparent: true,
        opacity: baseOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(
        (Math.random() - 0.5) * 140,
        (Math.random() - 0.5) * 90,
        -30 - Math.random() * 80
      );
      const s = 24 + Math.random() * 34;
      sprite.scale.set(s, s, 1);
      scene.add(sprite);
      nebulaSprites.push({ sprite, baseOpacity });
    }

    // Pure circular radial-gradient star texture (zero square pixels, zero cross artifacts)
    const starCanvas = document.createElement('canvas');
    starCanvas.width = 128;
    starCanvas.height = 128;
    const sCtx = starCanvas.getContext('2d')!;
    const sGrad = sCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
    sGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    sGrad.addColorStop(0.14, 'rgba(245, 247, 255, 0.94)');
    sGrad.addColorStop(0.36, 'rgba(199, 210, 230, 0.38)');
    sGrad.addColorStop(0.7, 'rgba(148, 168, 216, 0.06)');
    sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 128, 128);
    const starTex = new THREE.CanvasTexture(starCanvas);
    starTex.colorSpace = THREE.SRGBColorSpace;
    starTex.generateMipmaps = true;
    starTex.minFilter = THREE.LinearMipmapLinearFilter;
    starTex.magFilter = THREE.LinearFilter;

    // 3-Layer Depth Starfield: (1) fine stellar dust, (2) medium halo stars, (3) rare twinkling stars
    const starPalette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xf5f7ff),
      new THREE.Color(0xc7d2e6),
      new THREE.Color(0xdbeafe),
    ];

    // Layer 1: Fine stellar dust (far background)
    const dustGeo = new THREE.BufferGeometry();
    const dustPos: number[] = [];
    const dustColors: number[] = [];
    for (let i = 0; i < 2600; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = i < 900 ? 28 + Math.random() * 180 : 210 + Math.random() * 7600;
      dustPos.push(
        Math.sin(phi) * Math.cos(theta) * r,
        Math.cos(phi) * r * 0.76,
        Math.sin(phi) * Math.sin(theta) * r
      );
      const col = starPalette[i % starPalette.length];
      dustColors.push(col.r, col.g, col.b);
    }
    dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('color', new THREE.Float32BufferAttribute(dustColors, 3));
    const dustMat = new THREE.PointsMaterial({
      map: starTex,
      size: 3.4,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      alphaTest: 0.004,
      opacity: isInitSunset ? 0.36 : 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const dustStars = new THREE.Points(dustGeo, dustMat);
    scene.add(dustStars);

    // Layer 2: Medium stars with soft circular halo (mid depth)
    const mediumGeo = new THREE.BufferGeometry();
    const mediumPos: number[] = [];
    const mediumColors: number[] = [];
    for (let i = 0; i < 650; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = i < 280 ? 24 + Math.random() * 130 : 155 + Math.random() * 5200;
      mediumPos.push(
        Math.sin(phi) * Math.cos(theta) * r,
        Math.cos(phi) * r * 0.75,
        Math.sin(phi) * Math.sin(theta) * r
      );
      const col = starPalette[(i * 3) % starPalette.length];
      mediumColors.push(col.r, col.g, col.b);
    }
    mediumGeo.setAttribute('position', new THREE.Float32BufferAttribute(mediumPos, 3));
    mediumGeo.setAttribute('color', new THREE.Float32BufferAttribute(mediumColors, 3));
    const mediumMat = new THREE.PointsMaterial({
      map: starTex,
      size: 6.2,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      alphaTest: 0.004,
      opacity: isInitSunset ? 0.48 : 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mediumStars = new THREE.Points(mediumGeo, mediumMat);
    scene.add(mediumStars);

    // Layer 3: Rare bright stars with subtle organic asynchronous twinkling
    const twinkleCount = 160;
    const twinkleGeo = new THREE.BufferGeometry();
    const twinklePos = new Float32Array(twinkleCount * 3);
    const twinkleColor = new Float32Array(twinkleCount * 3);
    const twinkleSize = new Float32Array(twinkleCount);
    const twinklePhase = new Float32Array(twinkleCount);
    const twinkleSpeed = new Float32Array(twinkleCount);
    for (let i = 0; i < twinkleCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = i < 90 ? 22 + Math.random() * 110 : 140 + Math.random() * 3800;
      twinklePos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      twinklePos[i * 3 + 1] = Math.cos(phi) * r * 0.74;
      twinklePos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      const col = starPalette[i % starPalette.length];
      twinkleColor[i * 3] = col.r;
      twinkleColor[i * 3 + 1] = col.g;
      twinkleColor[i * 3 + 2] = col.b;
      twinkleSize[i] = 7.5 + Math.random() * 6.5;
      twinklePhase[i] = Math.random() * Math.PI * 2;
      twinkleSpeed[i] = 0.8 + Math.random() * 1.9;
    }
    twinkleGeo.setAttribute('position', new THREE.BufferAttribute(twinklePos, 3));
    twinkleGeo.setAttribute('aColor', new THREE.BufferAttribute(twinkleColor, 3));
    twinkleGeo.setAttribute('aSize', new THREE.BufferAttribute(twinkleSize, 1));
    twinkleGeo.setAttribute('aPhase', new THREE.BufferAttribute(twinklePhase, 1));
    twinkleGeo.setAttribute('aSpeed', new THREE.BufferAttribute(twinkleSpeed, 1));

    const twinkleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTex: { value: starTex },
        uTime: { value: 0 },
        uOpacity: { value: isInitSunset ? 0.56 : 0.92 },
        uTint: { value: new THREE.Color(isInitSunset ? 0xffe4cc : 0xffffff) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float wave = 0.72 + 0.28 * sin(uTime * aSpeed + aPhase);
          vTwinkle = wave;
          vColor = aColor;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (0.88 + 0.22 * wave);
        }
      `,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform float uOpacity;
        uniform vec3 uTint;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec4 tex = texture2D(uTex, gl_PointCoord);
          if (tex.a < 0.01) discard;
          gl_FragColor = vec4(vColor * uTint * tex.rgb, tex.a * uOpacity * vTwinkle);
        }
      `,
    });
    const twinkleStars = new THREE.Points(twinkleGeo, twinkleMat);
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

      [1.45, 1.75, 2.05].forEach((mult, idx) => {
        const r = baseRadius * mult;
        const ringMat = new THREE.MeshBasicMaterial({
          color: idx === 1 ? colorHex : 0xffffff,
          transparent: true,
          opacity: idx === 1 ? 0.58 : 0.28,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        });
        if (idx === 1) {
          accentRingMat = ringMat;
        }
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
      sys.add(
        new THREE.Points(
          pGeo,
          new THREE.PointsMaterial({
            color: 0xffffff,
            size: 0.032,
            transparent: true,
            opacity: 0.7,
            blending: THREE.AdditiveBlending,
          })
        )
      );
      return { group: sys, accentRingMat };
    }

    function createParticleHighway(startVec: THREE.Vector3, endVec: THREE.Vector3) {
      const group = new THREE.Group();
      const lineGeo = new THREE.BufferGeometry().setFromPoints([startVec, endVec]);
      group.add(
        new THREE.Line(
          lineGeo,
          new THREE.LineBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.22,
            blending: THREE.AdditiveBlending,
          })
        )
      );

      const pts: number[] = [];
      for (let i = 0; i < 40; i++) {
        const t = Math.random();
        const v = new THREE.Vector3().lerpVectors(startVec, endVec, t);
        v.x += (Math.random() - 0.5) * 0.16;
        v.y += (Math.random() - 0.5) * 0.16;
        v.z += (Math.random() - 0.5) * 0.16;
        pts.push(v.x, v.y, v.z);
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      group.add(
        new THREE.Points(
          pGeo,
          new THREE.PointsMaterial({
            color: 0xffffff,
            size: 0.03,
            transparent: true,
            opacity: 0.65,
            blending: THREE.AdditiveBlending,
          })
        )
      );
      return group;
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

    const centralAtomOrbits = createAtomOrbitBundles(4.2, 2.1, 3, 6, 0.24);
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
      if (sel.type === 'pole' && sel.poleIdx >= 0 && poleGroups[sel.poleIdx]) {
        poleGroups[sel.poleIdx].group.getWorldPosition(_targetWorldPos);
        _desiredCamPos.copy(_targetWorldPos).add(_camOffsetPole);
        _desiredCamLook.copy(_targetWorldPos).add(_camLookPole);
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
          _desiredCamPos
            .copy(_targetWorldPos)
            .add(isDeep ? _camOffsetDeepSub : _camOffsetSub);
          _desiredCamLook
            .copy(_targetWorldPos)
            .add(isDeep ? _camLookDeepSub : _camLookSub);
          return;
        }
      }
      _desiredCamPos.copy(_defaultCamPos);
      _desiredCamLook.copy(_defaultCamLook);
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
      controlOrb.shaderMat.uniforms.uTint.value.setHex(th.hex);
      controlOrb.glowSprite.material.color.setHex(th.hex);
      blueRim.color.setHex(th.rimHex);
      robotSystem.applyTheme(th);
      if (scanPulseTimer <= 0) {
        setBeamColor(th.hex);
      }
      poleGroups.forEach((pg) => {
        if (pg.isNeutralThemeBound) {
          pg.orbShaderMat.uniforms.uTint.value.setHex(th.hex);
          pg.orbGlowSprite.material.color.setHex(th.hex);
          pg.accentRingMat?.color.setHex(th.hex);
        }
      });
    }

    function applyAppearanceToScene(mode: AppearanceMode) {
      const isSunset = mode === 'sunset';
      skyDome.visible = isSunset;

      if (isSunset) {
        // Golden Hour Sunset atmosphere (never white background!)
        scene.background = new THREE.Color(0x261a33);
        scene.fog = new THREE.FogExp2(0x4b2b3d, 0.00028);

        hemiLight.color.setHex(0x6d77c2);
        hemiLight.groundColor.setHex(0x8c4a3c);
        hemiLight.intensity = 1.25;

        keyLight.color.setHex(0xffdfc2);
        keyLight.intensity = 1.05;
        keyLight.position.set(-18, 32, 22);

        sunsetSunLight.color.setHex(0xffb36b);
        sunsetSunLight.intensity = 2.95;

        dustMat.color.setHex(0xffe0c4);
        dustMat.opacity = 0.36;
        mediumMat.color.setHex(0xffe6d0);
        mediumMat.opacity = 0.48;
        twinkleMat.uniforms.uTint.value.setHex(0xffe4cc);
        twinkleMat.uniforms.uOpacity.value = 0.56;

        nebulaSprites.forEach((n) => {
          n.sprite.material.opacity = n.baseOpacity * 0.42;
          n.sprite.material.color.setHex(0xf4a27e);
        });
      } else {
        // Deep Anti-Glare Night atmosphere (#05070C + ultra-dimmed nebulae & calm starfield)
        scene.background = new THREE.Color(0x05070c);
        scene.fog = new THREE.FogExp2(0x05070c, 0.00028);

        hemiLight.color.setHex(0xcbd8f0);
        hemiLight.groundColor.setHex(0x05070c);
        hemiLight.intensity = 0.44;

        keyLight.color.setHex(0xeef2fa);
        keyLight.intensity = 1.48;
        keyLight.position.set(6, 12, 8);

        sunsetSunLight.intensity = 0;

        dustMat.color.setHex(0xd8e2f4);
        dustMat.opacity = 0.42;
        mediumMat.color.setHex(0xe2eaf8);
        mediumMat.opacity = 0.56;
        twinkleMat.uniforms.uTint.value.setHex(0xdce6f7);
        twinkleMat.uniforms.uOpacity.value = 0.65;

        nebulaSprites.forEach((n) => {
          n.sprite.material.opacity = n.baseOpacity * 0.34;
          n.sprite.material.color.setHex(0x7d92bd);
        });
      }

      for (let i = 0; i < allOrbMaterials.length; i++) {
        const entry = allOrbMaterials[i];
        entry.shaderMat.uniforms.uSunset.value = isSunset ? 1.0 : 0.0;
        entry.shaderMat.transparent = !isSunset;
        entry.shaderMat.blending = isSunset
          ? THREE.NormalBlending
          : THREE.AdditiveBlending;
        entry.shaderMat.depthWrite = isSunset;
        entry.shaderMat.needsUpdate = true;
        entry.glowSprite.material.opacity = isSunset ? 0.58 : 0.9;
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
          'maestro-3d-label absolute -translate-x-1/2 -translate-y-1/2 text-[13px] font-medium tracking-wider text-[#E8ECF4] whitespace-nowrap pointer-events-auto cursor-pointer drop-shadow-[0_0_12px_rgba(0,0,0,0.95)] transition-transform duration-150 hover:scale-105 bg-transparent border-0';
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
            ? 1.42
            : Math.max(0.42, 0.85 * Math.pow(0.7, depth - 2));
        const orbR =
          depth === 1
            ? 0.15
            : Math.max(0.055, 0.13 * Math.pow(0.74, depth - 1));
        const lblOffset =
          depth === 1
            ? -0.3
            : -Math.max(0.16, 0.28 * Math.pow(0.78, depth - 1));

        subs.forEach((sub, sIdx) => {
          const path = [...prefixPath, sIdx];
          const pathKey = `${pIdx}:${path.join('.')}`;
          const nodeKey = `sub:${pathKey}`;
          const angle =
            (sIdx / Math.max(subs.length, 1)) * Math.PI * 2 + depth * 0.45;
          const sx = Math.cos(angle) * orbitR;
          const sy = Math.sin(angle) * orbitR * 0.72;
          const sz = Math.sin(angle * 1.4) * orbitR * 0.34;

          const customSubHexStr = sub.accentColor || sub.customModule?.accentColor;
          const parsedSubHex =
            customSubHexStr && /^#[0-9a-f]{6}$/i.test(customSubHexStr)
              ? Number.parseInt(customSubHexStr.slice(1), 16)
              : null;
          const sTint =
            parsedSubHex !== null
              ? parsedSubHex
              : sub.status === 'verified'
                ? 0x6ee7b7
                : sub.status === 'warning'
                  ? 0xfbbf24
                  : 0xffffff;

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
          subMeshesCollector.push({
            orbGroup: subOrb.group,
            glowSprite: subOrb.glowSprite,
            baseRadius: orbR,
            pathKey,
            subPath: path,
          });

          if ((sub.children && sub.children.length > 0) || sub.customModule) {
            const miniRing = new THREE.Mesh(
              new THREE.RingGeometry(orbR * 1.48, orbR * 1.62, 48),
              new THREE.MeshBasicMaterial({
                color: sTint,
                transparent: true,
                opacity: 0.45,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
              })
            );
            miniRing.rotation.x = Math.PI / 2.4;
            subOrb.group.add(miniRing);
          }

          const subLineGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(sx, sy, sz),
          ]);
          parentGroup.add(
            new THREE.Line(
              subLineGeo,
              new THREE.LineBasicMaterial({
                color: sTint,
                transparent: true,
                opacity: depth === 1 ? 0.32 : 0.24,
                blending: THREE.AdditiveBlending,
              })
            )
          );

          if (labelsLayer) {
            const subLbl = document.createElement('button');
            subLbl.type = 'button';
            subLbl.className = `maestro-3d-label absolute -translate-x-1/2 -translate-y-1/2 ${
              depth === 1 ? 'text-[11px] text-zinc-200' : 'text-[10px] text-sky-200/90'
            } font-normal tracking-wide whitespace-nowrap pointer-events-auto cursor-pointer drop-shadow-[0_0_10px_rgba(0,0,0,0.98)] transition-transform duration-150 hover:text-white hover:scale-105 bg-transparent border-0`;
            subLbl.innerText = sub.name;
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
        if (!useSpiralGalaxy) {
          const angle = (pIdx / Math.max(total, 1)) * Math.PI * 2 - Math.PI * 0.75;
          px = Math.cos(angle) * 4.15;
          py = Math.sin(angle) * 2.25;
          pz = Math.sin(angle * 2) * 0.85;
        } else {
          // Unlimited spiral / Fibonacci galactic placement to accommodate hundreds of planets cleanly
          const spiralR = 4.6 + Math.sqrt(pIdx + 1) * 3.7;
          const theta = pIdx * 2.3999632297;
          px = Math.cos(theta) * spiralR;
          pz = Math.sin(theta) * spiralR * 0.86;
          py = Math.sin(pIdx * 0.78) * (1.8 + Math.min(28, Math.sqrt(total) * 1.4));
        }

        const group = new THREE.Group();
        group.position.set(px, py, pz);
        universe.add(group);
        nodeObjById.set(pole.id, group);

        const highway = createParticleHighway(
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(px, py, pz)
        );
        universe.add(highway);

        const pWarn = pole.subSpheres.some((s) => s.status === 'warning');
        const pAllOk =
          pole.subSpheres.length > 0 &&
          pole.subSpheres.every((s) => s.status === 'verified');
        const customHexStr = pole.customModule?.accentColor;
        const parsedCustomHex =
          customHexStr && /^#[0-9a-f]{6}$/i.test(customHexStr)
            ? Number.parseInt(customHexStr.slice(1), 16)
            : null;
        const isNeutralThemeBound = parsedCustomHex === null && !pWarn && !pAllOk;
        const pTint =
          parsedCustomHex !== null
            ? parsedCustomHex
            : data.isStudyMode
              ? th.hex
              : pWarn
                ? 0xfbbf24
                : pAllOk
                  ? 0x6ee7b7
                  : th.hex;

        const isAdaptiveProject =
          data.workspaceProfile === 'projet' || Boolean(data.projectMeta);
        const weight = Math.max(
          1,
          Math.min(5, Math.round(pole.weight ?? 2 + Math.min(3, pole.subSpheres.length)))
        );
        const doneCount = pole.subSpheres.filter(
          (s) => s.workStatus === 'done' || s.status === 'verified'
        ).length;
        const inProgCount = pole.subSpheres.filter(
          (s) => s.workStatus === 'in_progress'
        ).length;
        const doneRatio =
          pole.subSpheres.length > 0
            ? (doneCount + inProgCount * 0.5) / pole.subSpheres.length
            : Math.max(0, Math.min(1, (pole.progressPct ?? 0) / 100));

        const poleRadius = isAdaptiveProject
          ? 0.32 + weight * 0.052 + doneRatio * 0.075
          : 0.42;
        const orbIntensity = isAdaptiveProject
          ? 1.65 + doneRatio * 0.95
          : 2.0;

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

        if (labelsLayer) {
          const nodeKey = `pole:${pIdx}`;
          const poleLbl = document.createElement('button');
          poleLbl.type = 'button';
          poleLbl.className =
            'maestro-3d-label absolute -translate-x-1/2 -translate-y-1/2 text-[13px] font-medium tracking-wide text-[#E8ECF4] whitespace-nowrap pointer-events-auto cursor-pointer drop-shadow-[0_0_12px_rgba(0,0,0,0.95)] transition-transform duration-150 hover:scale-105 bg-transparent border-0';
          poleLbl.innerText = isAdaptiveProject
            ? `${pole.name} · ${Math.round(doneRatio * 100)}%`
            : pole.name;
          poleLbl.onclick = () => handleSphereInteraction('pole', pIdx, -1);
          poleLbl.onmouseenter = () => {
            hoveredDomLabelKey = nodeKey;
          };
          poleLbl.onmouseleave = () => {
            if (hoveredDomLabelKey === nodeKey) hoveredDomLabelKey = null;
          };
          labelsLayer.appendChild(poleLbl);
          labelItems.push({
            el: poleLbl,
            obj: poleOrb.group,
            offsetY: -(poleRadius + 0.26),
            nodeKey,
            depth: 0,
            poleIdx: pIdx,
          });
        }

        const subMeshes: SubMeshEntry[] = [];
        buildSubOrbitalTree(pole.subSpheres, group, pIdx, [], 1, subMeshes);

        poleGroups.push({
          group,
          highway,
          poleOrbGroup: poleOrb.group,
          planetaryRings,
          isNeutralThemeBound,
          orbShaderMat: poleOrb.shaderMat,
          orbGlowSprite: poleOrb.glowSprite,
          baseRadius: poleRadius,
          accentRingMat: ringSys.accentRingMat,
          subMeshes,
        });
      });

      // Build Gravitational Edges (inter-node Bezier filaments + data pulses)
      (data.edges || []).forEach((edge, eIdx) => {
        if (!nodeObjById.has(edge.fromId) || !nodeObjById.has(edge.toId)) return;
        const colorHex =
          edge.kind === 'financial'
            ? 0x34d399
            : edge.kind === 'data'
              ? 0xa78bfa
              : 0x38bdf8;
        const linePositions = new Float32Array((EDGE_SEGMENTS + 1) * 3);
        const lineGeo = new THREE.BufferGeometry();
        const lineAttr = new THREE.BufferAttribute(linePositions, 3);
        lineGeo.setAttribute('position', lineAttr);
        const line = new THREE.Line(
          lineGeo,
          new THREE.LineBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.62,
            blending: THREE.AdditiveBlending,
          })
        );
        edgeGroupRoot.add(line);

        const pulsePositions = new Float32Array(EDGE_PULSE_COUNT * 3);
        const pulseGeo = new THREE.BufferGeometry();
        const pulseAttr = new THREE.BufferAttribute(pulsePositions, 3);
        pulseGeo.setAttribute('position', pulseAttr);
        const pulses = new THREE.Points(
          pulseGeo,
          new THREE.PointsMaterial({
            color: colorHex,
            map: starTex,
            size: 0.24,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        edgeGroupRoot.add(pulses);

        edgeVisuals.push({
          fromId: edge.fromId,
          toId: edge.toId,
          kind: edge.kind,
          line,
          lineAttr,
          pulses,
          pulseAttr,
          speed: 0.28 + (eIdx % 3) * 0.08,
        });
      });
    }

    function centerOnGalaxy() {
      dive.active = false;
      dive.triggeredDone = false;
      setFlashVisual(0, 0.7);

      _galaxyBox.makeEmpty();
      controlOrb.group.getWorldPosition(_galaxyPosTemp);
      _galaxyBox.expandByPoint(_galaxyPosTemp);

      for (let i = 0; i < poleGroups.length; i++) {
        const pg = poleGroups[i];
        pg.group.getWorldPosition(_galaxyPosTemp);
        _galaxyBox.expandByPoint(_galaxyPosTemp);
        for (let s = 0; s < pg.subMeshes.length; s++) {
          pg.subMeshes[s].orbGroup.getWorldPosition(_galaxyPosTemp);
          _galaxyBox.expandByPoint(_galaxyPosTemp);
        }
      }

      if (_galaxyBox.isEmpty()) {
        startCameraGlide(_defaultCamPos, _defaultCamLook, 0.72);
      } else {
        _galaxyBox.getCenter(_galaxyCenter);
        _galaxyBox.getSize(_galaxySize);
        const radius = Math.max(4.6, _galaxySize.length() * 0.52);
        const vFov = THREE.MathUtils.degToRad(baseFov);
        const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * camera.aspect);
        const halfFov = Math.min(vFov, hFov) * 0.5;
        const fitDistance = THREE.MathUtils.clamp(
          (radius / Math.max(0.15, Math.sin(halfFov))) * 1.24,
          13.5,
          5600
        );

        const viewDir = new THREE.Vector3(0.06, 0.26, 0.96).normalize();
        const targetPos = _galaxyCenter.clone().addScaledVector(viewDir, fitDistance);
        const targetLook = _galaxyCenter.clone();
        if (poleGroups.length <= 8) {
          targetLook.x += 0.35;
        }
        startCameraGlide(targetPos, targetLook, 0.75);
      }

      scanPulseTimer = 1.0;
      setBeamColor((THEMES[themeKeyRef.current] || THEMES.white).hex);
    }

    sceneApiRef.current = {
      rebuildHierarchy,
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
        startCameraGlide(_defaultCamPos, _defaultCamLook, 0.7);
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
            clock.getDelta();
            onResize();
            tick();
          }
        }
      },
    };

    rebuildHierarchy(projectData, langRef.current, themeKeyRef.current);
    applyThemeToScene(themeKeyRef.current);
    applyAppearanceToScene(appearanceModeRef.current);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onControlsStart = () => {
      camGlide.active = false;
      dive.active = false;
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
    };
    controls.addEventListener('start', onControlsStart);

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
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', clearKeys);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let isPaused = viewModeRef.current !== '3d';

    // Screen-space collision rectangles for clean LOD when hundreds of planets are shown
    const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

    function updateProjectedLabels() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const rightReserve = w < 1280 ? 375 : w < 1536 ? 415 : 455;
      const sel = selectionRef.current;
      const selectedKey = getSelectionNodeKey(sel);
      const activeHoverKey = hoveredDomLabelKey || hoveredNodeKey;
      const camDistToTarget = camera.position.distanceTo(controls.target);
      const declutterMainPlanets = poleGroups.length > 14 || camDistToTarget > 400;
      placedBoxes.length = 0;

      // Priority pass: Control, hovered, selected, main poles (depth 0), then sub-spheres (depth >= 1)
      const ordered = [...labelItems].sort((a, b) => {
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

      for (let i = 0; i < ordered.length; i++) {
        const item = ordered[i];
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
          item.el.style.opacity = '0';
          item.el.style.pointerEvents = 'none';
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
          item.el.style.opacity = '0';
          item.el.style.pointerEvents = 'none';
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
          item.el.style.opacity = '0';
          item.el.style.pointerEvents = 'none';
          continue;
        }

        // Screen-space overlap suppression in dense/distant galaxy views (never hides hovered/selected/control)
        if (declutterMainPlanets && !isHighlighted && !item.isControl) {
          const boxW = depth === 0 ? 104 : 84;
          const boxH = 22;
          const x1 = x - boxW * 0.5;
          const x2 = x + boxW * 0.5;
          const y1 = y - boxH * 0.5;
          const y2 = y + boxH * 0.5;
          let overlaps = false;
          for (let b = 0; b < placedBoxes.length; b++) {
            const pb = placedBoxes[b];
            if (x1 < pb.x2 && x2 > pb.x1 && y1 < pb.y2 && y2 > pb.y1) {
              overlaps = true;
              break;
            }
          }
          if (overlaps) {
            item.el.style.opacity = '0';
            item.el.style.pointerEvents = 'none';
            continue;
          }
          placedBoxes.push({ x1, y1, x2, y2 });
        }

        item.el.style.opacity = String(lodAlpha);
        item.el.style.pointerEvents = lodAlpha > 0.25 ? 'auto' : 'none';
        item.el.style.left = `${x}px`;
        item.el.style.top = `${y}px`;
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

    function tick() {
      if (disposed || isPaused || viewModeRef.current !== '3d') {
        frameId = 0;
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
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

      for (let pIdx = 0; pIdx < poleGroups.length; pIdx++) {
        const pg = poleGroups[pIdx];
        pg.planetaryRings.rotation.z -= dt * 0.36;

        const isPoleActive = sel.poleIdx === pIdx;
        const pScale = isPoleActive ? 1.42 : 1.0;
        _scaleVec.set(pScale, pScale, pScale);
        pg.poleOrbGroup.scale.lerp(_scaleVec, 1 - Math.exp(-5 * dt));

        // Keep distant planets shining brightly as navigable stars when zoomed out far
        const poleGlowScale = pg.baseRadius * (5.2 + starBoost);
        pg.orbGlowSprite.scale.set(poleGlowScale, poleGlowScale, 1);

        const rScale = isPoleActive ? 1.35 : 0.85;
        _scaleVec.set(rScale, rScale, 1);
        pg.planetaryRings.scale.lerp(_scaleVec, 1 - Math.exp(-5 * dt));

        if (sel.type === 'pole' && sel.poleIdx === pIdx) {
          _targetLocalPos.copy(pg.group.position);
          pg.group.getWorldPosition(_targetWorldPos);
          _hoverOffset.set(0, 1.5, 0.9);
        }

        for (let sIdx = 0; sIdx < pg.subMeshes.length; sIdx++) {
          const sm = pg.subMeshes[sIdx];
          const isSubSelected =
            sel.type === 'sub' && sm.pathKey === activeSubKey;
          const sScale = isSubSelected ? 1.65 : 1.0;
          _scaleVec.set(sScale, sScale, sScale);
          sm.orbGroup.scale.lerp(_scaleVec, 1 - Math.exp(-6 * dt));

          const subGlowScale = sm.baseRadius * (5.2 + starBoost * 0.45);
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
      controls.removeEventListener('start', onControlsStart);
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
  }, [projectData, lang]);

  useEffect(() => {
    sceneApiRef.current?.updateControlLabel(lang);
  }, [lang]);

  useEffect(() => {
    sceneApiRef.current?.applyTheme(themeKey);
  }, [themeKey]);

  useEffect(() => {
    sceneApiRef.current?.applyAppearance(appearanceMode);
  }, [appearanceMode]);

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
      <div className="fixed inset-0 bg-gradient-to-br from-[#0A0C12] via-[#0D1018] to-[#0F131C] flex items-center justify-center pointer-events-none">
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
    </>
  );
}
