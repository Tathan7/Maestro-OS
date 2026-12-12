import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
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
  isControl?: boolean;
  depth?: number;
  poleIdx?: number;
}

interface SubMeshEntry {
  orbGroup: THREE.Group;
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
const _defaultCamPos = new THREE.Vector3(-1.1, 1.4, 13.0);
const _defaultCamLook = new THREE.Vector3(-1.4, 0, 0);
const _camOffsetPole = new THREE.Vector3(0.8, 0.9, 6.2);
const _camLookPole = new THREE.Vector3(0.9, 0, 0);
const _camOffsetSub = new THREE.Vector3(0.7, 0.7, 5.2);
const _camLookSub = new THREE.Vector3(0.8, 0, 0);
const _camOffsetDeepSub = new THREE.Vector3(0.45, 0.45, 3.2);
const _camLookDeepSub = new THREE.Vector3(0.45, 0, 0);

// Pre-allocated vectors for 650ms subjective POV dive & Bezier edges (zero GC in render loop)
const _diveStartPos = new THREE.Vector3();
const _diveStartLook = new THREE.Vector3();
const _diveTargetWorld = new THREE.Vector3();
const _diveEndPos = new THREE.Vector3();
const _diveDir = new THREE.Vector3();
const _edgeA = new THREE.Vector3();
const _edgeB = new THREE.Vector3();
const _edgeMid = new THREE.Vector3();
const _edgePt = new THREE.Vector3();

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
    accent: s.accentColor || s.customModule?.accentColor || '',
    children: serializeSubTree(s.children),
  }));
}

function getHierarchySignature(data: ProjectData, currentLang: LangCode): string {
  return JSON.stringify({
    lang: currentLang,
    isStudy: Boolean(data.isStudyMode),
    poles: data.poles.map((p) => ({
      id: p.id,
      name: p.name,
      accent: p.customModule?.accentColor || '',
      subs: serializeSubTree(p.subSpheres),
    })),
    edges: (data.edges || []).map((e) => `${e.id}:${e.fromId}->${e.toId}:${e.kind}`),
  });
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
    cancelDiveAndResetFov: () => void;
    centerOnCore: () => void;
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
    renderer.toneMappingExposure = 1.35;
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
    const initBgHex = appearanceModeRef.current === 'paper' ? 0xefece4 : 0x0b0e14;
    scene.background = new THREE.Color(initBgHex);
    scene.fog = new THREE.FogExp2(initBgHex, 0.012);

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
      220
    );
    camera.position.copy(_defaultCamPos);
    const currentCamLook = _defaultCamLook.clone();

    // 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x09090b, 0.65);
    scene.add(hemiLight);
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.0);
    keyLight.position.set(6, 12, 8);
    scene.add(keyLight);
    const initialTheme = THEMES[themeKeyRef.current] || THEMES.white;
    const blueRim = new THREE.PointLight(initialTheme.rimHex, 4.2, 26);
    blueRim.position.set(-5, -2, 4);
    scene.add(blueRim);

    // Procedural Nebula & Star Textures
    const nebCanvas = document.createElement('canvas');
    nebCanvas.width = 256;
    nebCanvas.height = 256;
    const nCtx = nebCanvas.getContext('2d')!;
    const nGrad = nCtx.createRadialGradient(128, 128, 6, 128, 128, 124);
    nGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    nGrad.addColorStop(0.45, 'rgba(180, 205, 240, 0.05)');
    nGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    nCtx.fillStyle = nGrad;
    nCtx.fillRect(0, 0, 256, 256);
    const nebTex = new THREE.CanvasTexture(nebCanvas);
    nebTex.colorSpace = THREE.SRGBColorSpace;

    for (let i = 0; i < 18; i++) {
      const spriteMat = new THREE.SpriteMaterial({
        map: nebTex,
        transparent: true,
        opacity: 0.32 + Math.random() * 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(
        (Math.random() - 0.5) * 48,
        (Math.random() - 0.5) * 30,
        -20 - Math.random() * 18
      );
      const s = 15 + Math.random() * 18;
      sprite.scale.set(s, s, 1);
      scene.add(sprite);
    }

    const starCanvas = document.createElement('canvas');
    starCanvas.width = 128;
    starCanvas.height = 128;
    const sCtx = starCanvas.getContext('2d')!;
    const sGrad = sCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
    sGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    sGrad.addColorStop(0.18, 'rgba(255, 255, 255, 0.85)');
    sGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.15)');
    sGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 128, 128);
    sCtx.fillStyle = 'rgba(255,255,255,0.7)';
    sCtx.fillRect(63, 10, 2, 108);
    sCtx.fillRect(10, 63, 108, 2);
    const starTex = new THREE.CanvasTexture(starCanvas);
    starTex.colorSpace = THREE.SRGBColorSpace;

    const fineGeo = new THREE.BufferGeometry();
    const finePos: number[] = [];
    for (let i = 0; i < 2400; i++) {
      finePos.push(
        (Math.random() - 0.5) * 95,
        (Math.random() - 0.5) * 65,
        -5 - Math.random() * 55
      );
    }
    fineGeo.setAttribute('position', new THREE.Float32BufferAttribute(finePos, 3));
    const fineStars = new THREE.Points(
      fineGeo,
      new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.11,
        transparent: true,
        opacity: 0.72,
      })
    );
    scene.add(fineStars);

    const brightGeo = new THREE.BufferGeometry();
    const brightPos: number[] = [];
    for (let i = 0; i < 240; i++) {
      brightPos.push(
        (Math.random() - 0.5) * 80,
        (Math.random() - 0.5) * 52,
        -4 - Math.random() * 45
      );
    }
    brightGeo.setAttribute('position', new THREE.Float32BufferAttribute(brightPos, 3));
    const brightStars = new THREE.Points(
      brightGeo,
      new THREE.PointsMaterial({
        map: starTex,
        size: 0.62,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    scene.add(brightStars);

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
      const shaderMat = new THREE.ShaderMaterial({
        uniforms: {
          uTint: { value: new THREE.Color(tintHex) },
          uIntensity: { value: intensity },
        },
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vViewPosition;
          void main() {
            vNormal = normalize(normalMatrix * normal);
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            vViewPosition = -mvPosition.xyz;
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform vec3 uTint;
          uniform float uIntensity;
          varying vec3 vNormal;
          varying vec3 vViewPosition;
          void main() {
            vec3 normal = normalize(vNormal);
            vec3 viewDir = normalize(vViewPosition);
            float ndotv = max(dot(normal, viewDir), 0.0);
            vec3 col = mix(uTint, vec3(1.0, 1.0, 1.0), pow(ndotv, 1.45)) * uIntensity;
            float alpha = clamp(pow(ndotv, 0.8) * 1.2, 0.0, 1.0);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const hitMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 32), shaderMat);
      hitMesh.userData = userData;
      orbGroup.add(hitMesh);

      const glowSpriteMat = new THREE.SpriteMaterial({
        map: starTex,
        color: tintHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowSprite = new THREE.Sprite(glowSpriteMat);
      glowSprite.scale.set(radius * 5.2, radius * 5.2, 1);
      orbGroup.add(glowSprite);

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

    const recenterAnim = {
      active: false,
      elapsed: 0,
      duration: 0.7,
      startPos: new THREE.Vector3(),
      startLook: new THREE.Vector3(),
      startRotX: 0,
      startRotY: 0,
      targetRotY: 0,
      startZoom: 1,
      startFov: baseFov,
    };

    function setFlashVisual(opacity: number, scale: number) {
      const el = flashRef.current;
      if (!el) return;
      el.style.opacity = String(opacity);
      el.style.transform = `scale(${scale})`;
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

      recenterAnim.active = false;
      _diveStartPos.copy(camera.position);
      _diveStartLook.copy(currentCamLook);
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
      const isPaper = mode === 'paper';
      const bgHex = isPaper ? 0xefece4 : 0x0b0e14;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.012);
      const fineMat = fineStars.material as THREE.PointsMaterial;
      const brightMat = brightStars.material as THREE.PointsMaterial;
      if (isPaper) {
        fineMat.color.setHex(0x64748b);
        fineMat.opacity = 0.25;
        brightMat.opacity = 0.14;
      } else {
        fineMat.color.setHex(0xffffff);
        fineMat.opacity = 0.72;
        brightMat.opacity = 0.9;
      }
    }

    const sharedTextures = new Set<THREE.Texture>([
      nebTex,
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

      const labelsLayer = labelsRef.current;
      labelItems.forEach((item) => {
        item.el.onclick = null;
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
        labelsLayer.appendChild(coreLbl);
        labelItems.push({
          el: coreLbl,
          obj: controlOrb.group,
          offsetY: -0.95,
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
            labelsLayer.appendChild(subLbl);
            labelItems.push({
              el: subLbl,
              obj: subOrb.group,
              offsetY: lblOffset,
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
      data.poles.forEach((pole, pIdx) => {
        const angle = (pIdx / Math.max(total, 1)) * Math.PI * 2 - Math.PI * 0.75;
        const px = Math.cos(angle) * 4.15;
        const py = Math.sin(angle) * 2.25;
        const pz = Math.sin(angle * 2) * 0.85;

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

        const poleOrb = createBrightStarOrb(0.42, pTint, 2.0, {
          type: 'pole',
          poleIdx: pIdx,
          subIdx: -1,
        });
        group.add(poleOrb.group);
        interactiveMeshes.push(poleOrb.hitMesh);

        const ringSys = createPlanetaryRingSystem(0.46, pTint);
        const planetaryRings = ringSys.group;
        group.add(planetaryRings);

        if (labelsLayer) {
          const poleLbl = document.createElement('button');
          poleLbl.type = 'button';
          poleLbl.className =
            'maestro-3d-label absolute -translate-x-1/2 -translate-y-1/2 text-[13px] font-medium tracking-wide text-[#E8ECF4] whitespace-nowrap pointer-events-auto cursor-pointer drop-shadow-[0_0_12px_rgba(0,0,0,0.95)] transition-transform duration-150 hover:scale-105 bg-transparent border-0';
          poleLbl.innerText = pole.name;
          poleLbl.onclick = () => handleSphereInteraction('pole', pIdx, -1);
          labelsLayer.appendChild(poleLbl);
          labelItems.push({
            el: poleLbl,
            obj: poleOrb.group,
            offsetY: -0.68,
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
      cancelDiveAndResetFov: () => {
        dive.active = false;
        setFlashVisual(0, 0.7);
      },
      centerOnCore: () => {
        dive.active = false;
        dive.triggeredDone = false;
        setFlashVisual(0, 0.7);
        dragging = false;

        const targetRotY = Math.round(universe.rotation.y / (Math.PI * 2)) * (Math.PI * 2);
        const prefersReducedMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        if (prefersReducedMotion) {
          recenterAnim.active = false;
          camera.position.copy(_defaultCamPos);
          currentCamLook.copy(_defaultCamLook);
          camera.lookAt(currentCamLook);
          rotX = 0;
          rotY = targetRotY;
          universe.rotation.x = 0;
          universe.rotation.y = targetRotY;
          zoomFactor = 1.0;
          camera.fov = baseFov;
          camera.updateProjectionMatrix();
        } else {
          recenterAnim.startPos.copy(camera.position);
          recenterAnim.startLook.copy(currentCamLook);
          recenterAnim.startRotX = universe.rotation.x;
          recenterAnim.startRotY = universe.rotation.y;
          recenterAnim.targetRotY = targetRotY;
          recenterAnim.startZoom = zoomFactor;
          recenterAnim.startFov = camera.fov;
          recenterAnim.elapsed = 0;
          recenterAnim.active = true;
          rotX = 0;
          rotY = targetRotY;
        }

        scanPulseTimer = 1.0;
        setBeamColor((THEMES[themeKeyRef.current] || THEMES.white).hex);
      },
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

    let dragging = false;
    const prev = { x: 0, y: 0 };
    let rotY = 0;
    let rotX = 0;
    let zoomFactor = 1.0;
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      if (
        e.target !== renderer.domElement ||
        viewModeRef.current !== '3d' ||
        isWorkspaceOpenRef.current ||
        dive.active
      ) {
        return;
      }
      recenterAnim.active = false;
      dragging = true;
      prev.x = e.clientX;
      prev.y = e.clientY;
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
          dragging = false;
          handleSphereInteraction(d.type, d.poleIdx, d.subIdx, d.subPath);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      rotY += (e.clientX - prev.x) * 0.006;
      rotX = Math.max(-0.5, Math.min(0.5, rotX + (e.clientY - prev.y) * 0.004));
      prev.x = e.clientX;
      prev.y = e.clientY;
    };

    const onPointerUp = () => {
      dragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (
        viewModeRef.current !== '3d' ||
        isWorkspaceOpenRef.current ||
        dive.active
      ) {
        return;
      }
      e.preventDefault();
      recenterAnim.active = false;
      zoomFactor = Math.max(0.55, Math.min(1.85, zoomFactor + e.deltaY * 0.0009));
    };

    const onResize = () => {
      if (viewModeRef.current !== '3d') return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', onPointerUp);
    window.addEventListener('resize', onResize);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let isPaused = viewModeRef.current !== '3d';

    function updateProjectedLabels() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const rightReserve = w < 1280 ? 375 : w < 1536 ? 415 : 455;
      const sel = selectionRef.current;
      for (let i = 0; i < labelItems.length; i++) {
        const item = labelItems[i];
        const depth = item.depth ?? 0;
        const deepHidden =
          depth >= 2 && zoomFactor > 0.88 && sel.poleIdx !== item.poleIdx;
        if (deepHidden) {
          item.el.style.opacity = '0';
          item.el.style.pointerEvents = 'none';
          continue;
        }
        item.obj.getWorldPosition(_tempLabelV);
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
          _tempLabelV.z > 1
        ) {
          item.el.style.opacity = '0';
          item.el.style.pointerEvents = 'none';
        } else {
          item.el.style.opacity = '1';
          item.el.style.pointerEvents = 'auto';
          item.el.style.left = `${x}px`;
          item.el.style.top = `${y}px`;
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

    function tick() {
      if (disposed || isPaused || viewModeRef.current !== '3d') {
        frameId = 0;
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const sel = selectionRef.current;

      if (!recenterAnim.active) {
        if (!dragging && sel.type === 'control' && !dive.active) {
          rotY += dt * 0.09;
        }
        universe.rotation.y = THREE.MathUtils.damp(universe.rotation.y, rotY, 4.5, dt);
        universe.rotation.x = THREE.MathUtils.damp(universe.rotation.x, rotX, 4.5, dt);
      }

      centralAtomOrbits.rotation.y += dt * 0.12;
      centralAtomOrbits.rotation.z -= dt * 0.06;
      fineStars.rotation.y += dt * 0.012;
      brightStars.rotation.y += dt * 0.02;

      controlOrb.shaderMat.uniforms.uIntensity.value = 2.0 + Math.sin(elapsed * 2.4) * 0.25;

      _targetLocalPos.set(0, 0, 0);
      controlOrb.group.getWorldPosition(_targetWorldPos);
      _hoverOffset.set(0, 2.2, 0.75);
      _desiredCamPos.copy(_defaultCamPos);
      _desiredCamLook.copy(_defaultCamLook);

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

        const rScale = isPoleActive ? 1.35 : 0.85;
        _scaleVec.set(rScale, rScale, 1);
        pg.planetaryRings.scale.lerp(_scaleVec, 1 - Math.exp(-5 * dt));

        if (sel.type === 'pole' && sel.poleIdx === pIdx) {
          _targetLocalPos.copy(pg.group.position);
          pg.group.getWorldPosition(_targetWorldPos);
          _hoverOffset.set(0, 1.5, 0.9);
          _desiredCamPos.copy(_targetWorldPos).add(_camOffsetPole);
          _desiredCamLook.copy(_targetWorldPos).add(_camLookPole);
        }

        for (let sIdx = 0; sIdx < pg.subMeshes.length; sIdx++) {
          const sm = pg.subMeshes[sIdx];
          const isSubSelected =
            sel.type === 'sub' && sm.pathKey === activeSubKey;
          const sScale = isSubSelected ? 1.65 : 1.0;
          _scaleVec.set(sScale, sScale, sScale);
          sm.orbGroup.scale.lerp(_scaleVec, 1 - Math.exp(-6 * dt));

          if (isSubSelected) {
            sm.orbGroup.getWorldPosition(_targetWorldPos);
            _targetLocalPos.copy(_targetWorldPos);
            universe.worldToLocal(_targetLocalPos);
            const isDeep = sm.subPath.length >= 2;
            _hoverOffset.set(0, isDeep ? 0.65 : 0.95, isDeep ? 0.55 : 0.75);
            _desiredCamPos
              .copy(_targetWorldPos)
              .add(isDeep ? _camOffsetDeepSub : _camOffsetSub);
            _desiredCamLook
              .copy(_targetWorldPos)
              .add(isDeep ? _camLookDeepSub : _camLookSub);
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
        const accelEase = u * u * u; // accelerating plunge straight toward orb center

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
          currentCamLook.lerpVectors(
            _diveStartLook,
            _diveTargetWorld,
            Math.min(1, u * 1.45)
          );
          camera.lookAt(currentCamLook);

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
      } else if (recenterAnim.active) {
        recenterAnim.elapsed += dt;
        const u = Math.min(1, recenterAnim.elapsed / recenterAnim.duration);
        const ease = 1 - Math.pow(1 - u, 3); // 700ms easeOutCubic smooth return to core

        camera.position.lerpVectors(recenterAnim.startPos, _defaultCamPos, ease);
        currentCamLook.lerpVectors(recenterAnim.startLook, _defaultCamLook, ease);
        camera.lookAt(currentCamLook);

        rotX = THREE.MathUtils.lerp(recenterAnim.startRotX, 0, ease);
        rotY = THREE.MathUtils.lerp(recenterAnim.startRotY, recenterAnim.targetRotY, ease);
        universe.rotation.x = rotX;
        universe.rotation.y = rotY;
        zoomFactor = THREE.MathUtils.lerp(recenterAnim.startZoom, 1.0, ease);

        const targetFov = THREE.MathUtils.lerp(recenterAnim.startFov, baseFov, ease);
        if (Math.abs(camera.fov - targetFov) > 0.02) {
          camera.fov = targetFov;
          camera.updateProjectionMatrix();
        }

        if (u >= 1) {
          recenterAnim.active = false;
          camera.position.copy(_defaultCamPos);
          currentCamLook.copy(_defaultCamLook);
          camera.lookAt(currentCamLook);
          rotX = 0;
          rotY = recenterAnim.targetRotY;
          universe.rotation.x = 0;
          universe.rotation.y = recenterAnim.targetRotY;
          zoomFactor = 1.0;
          camera.fov = baseFov;
          camera.updateProjectionMatrix();
        }
      } else {
        if (Math.abs(zoomFactor - 1.0) > 0.001) {
          _desiredCamPos
            .sub(_desiredCamLook)
            .multiplyScalar(zoomFactor)
            .add(_desiredCamLook);
        }
        const camLambda = 1 - Math.exp(-3.2 * dt);
        camera.position.lerp(_desiredCamPos, camLambda);
        currentCamLook.lerp(_desiredCamLook, camLambda);
        camera.lookAt(currentCamLook);

        if (Math.abs(camera.fov - baseFov) > 0.05) {
          camera.fov = THREE.MathUtils.damp(camera.fov, baseFov, 6, dt);
          camera.updateProjectionMatrix();
        }
      }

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
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('blur', onPointerUp);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      labelItems.forEach((item) => {
        item.el.onclick = null;
        item.el.remove();
      });
      labelItems = [];
      poleGroups = [];
      edgeVisuals = [];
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

  if (webglFallback) {
    return (
      <div className="fixed inset-0 bg-gradient-to-br from-[#020308] via-[#070a14] to-[#020306] flex items-center justify-center pointer-events-none">
        <div className="text-center max-w-md px-6 text-zinc-400 text-xs">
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
