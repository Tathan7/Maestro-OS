import * as THREE from 'three';
import type { MaestroThemeConfig } from './themes';

export interface TechArmorTextures {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  haloTexture: THREE.CanvasTexture;
  dispose: () => void;
}

export interface MaestroRobotSystem {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  headUnit: THREE.Group;
  opticCore: THREE.Mesh;
  beamPivot: THREE.Group;
  particlePoints: THREE.Points;
  applyTheme: (theme: MaestroThemeConfig) => void;
  setScanColor: (colorHex: number) => void;
  update: (params: {
    dt: number;
    elapsed: number;
    targetLocalPos: THREE.Vector3;
    targetWorldPos: THREE.Vector3;
    hoverOffset: THREE.Vector3;
    scanPulseActive: boolean;
    effectsEnabled: boolean;
    isAiActive: boolean;
  }) => void;
  dispose: () => void;
}

/**
 * Generates procedural PBR armor maps (micro-engraved panel seams & brushed metallic grain)
 * plus a soft radial glow texture for anti-gravity halos, plasma nozzles, and wake particles.
 */
export function createTechArmorTextures(maxAnisotropy: number): TechArmorTextures {
  const size = 512;

  // 1. Bump map (linear data space)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  bCtx.fillStyle = '#8e8e8e';
  bCtx.fillRect(0, 0, size, size);

  // Fine brushed metallic grain
  for (let y = 0; y < size; y++) {
    const shade = 132 + Math.floor((Math.sin(y * 0.73) * 0.5 + Math.random() * 0.5) * 20);
    bCtx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.28)`;
    bCtx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 420; i++) {
    const sx = Math.random() * size;
    const sy = Math.random() * size;
    const len = 18 + Math.random() * 72;
    const lum = Math.random() > 0.5 ? 168 : 114;
    bCtx.fillStyle = `rgba(${lum}, ${lum}, ${lum}, 0.16)`;
    bCtx.fillRect(sx, sy, len, 1);
  }

  // Micro-engraved sci-fi armor panel lines & bevels
  const drawEngravedPath = (drawFn: (ctx: CanvasRenderingContext2D) => void, lineW = 3) => {
    bCtx.save();
    bCtx.lineCap = 'round';
    bCtx.lineJoin = 'round';

    // Bright outer micro-bevel
    bCtx.strokeStyle = 'rgba(204, 204, 204, 0.55)';
    bCtx.lineWidth = lineW + 2.4;
    bCtx.beginPath();
    drawFn(bCtx);
    bCtx.stroke();

    // Recessed dark seam
    bCtx.strokeStyle = '#2d2d2d';
    bCtx.lineWidth = lineW;
    bCtx.beginPath();
    drawFn(bCtx);
    bCtx.stroke();
    bCtx.restore();
  };

  drawEngravedPath((ctx) => {
    ctx.moveTo(0, 128);
    ctx.lineTo(140, 128);
    ctx.lineTo(176, 92);
    ctx.lineTo(336, 92);
    ctx.lineTo(372, 128);
    ctx.lineTo(512, 128);
  }, 3);

  drawEngravedPath((ctx) => {
    ctx.moveTo(0, 384);
    ctx.lineTo(120, 384);
    ctx.lineTo(164, 420);
    ctx.lineTo(348, 420);
    ctx.lineTo(392, 384);
    ctx.lineTo(512, 384);
  }, 3);

  drawEngravedPath((ctx) => {
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 92);
    ctx.moveTo(256, 420);
    ctx.lineTo(256, 512);
    ctx.moveTo(176, 92);
    ctx.lineTo(140, 256);
    ctx.lineTo(164, 420);
    ctx.moveTo(336, 92);
    ctx.lineTo(372, 256);
    ctx.lineTo(348, 420);
  }, 2.4);

  // Subtle recessed cooling louvers
  for (let i = 0; i < 4; i++) {
    const ly = 212 + i * 24;
    drawEngravedPath((ctx) => {
      ctx.moveTo(200, ly);
      ctx.lineTo(312, ly);
    }, 2);
  }

  // Micro fasteners
  const bolts = [
    [152, 112],
    [360, 112],
    [152, 400],
    [360, 400],
    [64, 152],
    [448, 152],
  ];
  bolts.forEach(([bx, by]) => {
    bCtx.fillStyle = '#363636';
    bCtx.beginPath();
    bCtx.arc(bx, by, 4, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.fillStyle = '#bababa';
    bCtx.beginPath();
    bCtx.arc(bx, by, 1.8, 0, Math.PI * 2);
    bCtx.fill();
  });

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = maxAnisotropy;

  // 2. Roughness map (linear data space: dark = smooth satin plate, light = rougher seam/grain)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const streak = 66 + Math.floor(Math.random() * 24);
    rCtx.fillStyle = `rgba(${streak}, ${streak}, ${streak}, 0.35)`;
    rCtx.fillRect(0, y, size, 1);
  }

  rCtx.strokeStyle = '#a8a8a8';
  rCtx.lineWidth = 4;
  rCtx.beginPath();
  rCtx.moveTo(0, 128);
  rCtx.lineTo(140, 128);
  rCtx.lineTo(176, 92);
  rCtx.lineTo(336, 92);
  rCtx.lineTo(372, 128);
  rCtx.lineTo(512, 128);
  rCtx.moveTo(0, 384);
  rCtx.lineTo(120, 384);
  rCtx.lineTo(164, 420);
  rCtx.lineTo(348, 420);
  rCtx.lineTo(392, 384);
  rCtx.lineTo(512, 384);
  rCtx.moveTo(176, 92);
  rCtx.lineTo(140, 256);
  rCtx.lineTo(164, 420);
  rCtx.moveTo(336, 92);
  rCtx.lineTo(372, 256);
  rCtx.lineTo(348, 420);
  rCtx.stroke();

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  roughnessMap.anisotropy = maxAnisotropy;

  // 3. Soft radial glow texture (SRGB for additive plasma/halo sprites & wake particles)
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const hCtx = haloCanvas.getContext('2d')!;
  const grad = hCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.58, 'rgba(255, 255, 255, 0.16)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  hCtx.fillStyle = grad;
  hCtx.fillRect(0, 0, 128, 128);
  const haloTexture = new THREE.CanvasTexture(haloCanvas);
  haloTexture.colorSpace = THREE.SRGBColorSpace;

  return {
    bumpMap,
    roughnessMap,
    haloTexture,
    dispose: () => {
      bumpMap.dispose();
      roughnessMap.dispose();
      haloTexture.dispose();
    },
  };
}

export function createMaestroRobot(
  initialTheme: MaestroThemeConfig,
  maxAnisotropy: number
): MaestroRobotSystem {
  const textures = createTechArmorTextures(maxAnisotropy);

  // --- PBR Materials ---
  const obsidianMat = new THREE.MeshPhysicalMaterial({
    color: 0x090a0f,
    metalness: 0.85,
    roughness: 0.28,
    clearcoat: 0.82,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1.6,
    bumpMap: textures.bumpMap,
    bumpScale: 0.012,
    roughnessMap: textures.roughnessMap,
  });

  const titaniumMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4d4d8,
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.3,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.5,
    bumpMap: textures.bumpMap,
    bumpScale: 0.006,
    roughnessMap: textures.roughnessMap,
  });

  const innerFrameMat = new THREE.MeshStandardMaterial({
    color: 0x161821,
    metalness: 0.88,
    roughness: 0.44,
    envMapIntensity: 1.15,
    bumpMap: textures.bumpMap,
    bumpScale: 0.008,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0x05060a,
    metalness: 0.95,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const coreGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: initialTheme.hex,
    emissiveIntensity: 2.8,
    roughness: 0.15,
    metalness: 0.1,
  });

  const neonTrimMat = new THREE.MeshStandardMaterial({
    color: initialTheme.rimHex,
    emissive: initialTheme.hex,
    emissiveIntensity: 2.35,
    roughness: 0.2,
    metalness: 0.3,
  });

  const opticCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: initialTheme.hex,
    emissiveIntensity: 3.4,
    roughness: 0.08,
    metalness: 0.1,
  });

  const plasmaRingMat = new THREE.MeshBasicMaterial({
    color: initialTheme.rimHex,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const antigravHaloMat = new THREE.MeshBasicMaterial({
    map: textures.haloTexture,
    color: initialTheme.hex,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // --- Root & Tilting Chassis ---
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  // 1. Pelvis / Anti-Gravity Base
  const pelvisPts = [
    new THREE.Vector2(0.01, -0.34),
    new THREE.Vector2(0.085, -0.31),
    new THREE.Vector2(0.145, -0.22),
    new THREE.Vector2(0.12, -0.10),
    new THREE.Vector2(0.01, -0.08),
  ];
  const pelvisMesh = new THREE.Mesh(new THREE.LatheGeometry(pelvisPts, 24), obsidianMat);
  chassisGroup.add(pelvisMesh);

  const pelvisCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.135, 0.011, 12, 36),
    titaniumMat
  );
  pelvisCollar.rotation.x = Math.PI / 2;
  pelvisCollar.position.y = -0.23;
  chassisGroup.add(pelvisCollar);

  const antigravRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.0045, 10, 48),
    plasmaRingMat
  );
  antigravRing.rotation.x = Math.PI / 2;
  antigravRing.position.y = -0.36;
  chassisGroup.add(antigravRing);

  const antigravHalo = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.84),
    antigravHaloMat
  );
  antigravHalo.rotation.x = -Math.PI / 2;
  antigravHalo.position.y = -0.40;
  chassisGroup.add(antigravHalo);

  // 2. Two-Shell Layered Armored Torso with Central Aperture
  const innerSpine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.095, 0.35, 12),
    innerFrameMat
  );
  innerSpine.position.set(0, 0.06, -0.02);
  chassisGroup.add(innerSpine);

  // Dorsal spine vertebrae plates (titanium)
  for (let i = 0; i < 4; i++) {
    const vert = new THREE.Mesh(
      new THREE.BoxGeometry(0.068, 0.042, 0.055),
      i % 2 === 0 ? titaniumMat : obsidianMat
    );
    vert.position.set(0, -0.06 + i * 0.075, -0.14);
    vert.rotation.x = -0.15;
    chassisGroup.add(vert);
  }

  // Sculpted outer carapace shell flanks (left & right leaving front chest aperture)
  const flankShape = new THREE.Shape();
  flankShape.moveTo(0.07, -0.11);
  flankShape.lineTo(0.21, -0.04);
  flankShape.lineTo(0.24, 0.14);
  flankShape.lineTo(0.15, 0.24);
  flankShape.lineTo(0.06, 0.21);
  flankShape.lineTo(0.11, 0.09);
  flankShape.closePath();

  const flankGeo = new THREE.ExtrudeGeometry(flankShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.018,
    bevelThickness: 0.018,
  });
  flankGeo.translate(0, 0, -0.08);

  const torsoFlankR = new THREE.Mesh(flankGeo, obsidianMat);
  torsoFlankR.rotation.y = -0.22;
  torsoFlankR.position.set(0.02, 0, 0.02);
  chassisGroup.add(torsoFlankR);

  const torsoFlankL = new THREE.Mesh(flankGeo, obsidianMat);
  torsoFlankL.scale.x = -1;
  torsoFlankL.rotation.y = 0.22;
  torsoFlankL.position.set(-0.02, 0, 0.02);
  chassisGroup.add(torsoFlankL);

  // Upper collar armor & clavicle bridge
  const collarBridge = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.024, 12, 32, Math.PI * 1.45),
    titaniumMat
  );
  collarBridge.rotation.x = Math.PI / 2.2;
  collarBridge.rotation.z = -Math.PI * 0.22;
  collarBridge.position.set(0, 0.23, 0.0);
  chassisGroup.add(collarBridge);

  // Neon chest aperture seam lines
  [-1, 1].forEach((side) => {
    const chestTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.16, 0.016),
      neonTrimMat
    );
    chestTrim.position.set(side * 0.12, 0.10, 0.13);
    chestTrim.rotation.z = side * -0.28;
    chestTrim.rotation.y = side * 0.22;
    chassisGroup.add(chestTrim);
  });

  // 3. Gyroscopic Energy Core inside central chest cavity
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 0.055, 0.095);
  chassisGroup.add(coreGroup);

  const coreSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.056, 24, 24),
    coreGlowMat
  );
  coreGroup.add(coreSphere);

  const gyroRing1 = new THREE.Group();
  gyroRing1.rotation.set(0.45, 0.2, 0.35);
  gyroRing1.add(
    new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.007, 12, 48), titaniumMat)
  );
  gyroRing1.add(
    new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.003, 8, 48), neonTrimMat)
  );
  coreGroup.add(gyroRing1);

  const gyroRing2 = new THREE.Group();
  gyroRing2.rotation.set(-0.55, 0.45, -0.3);
  gyroRing2.add(
    new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.006, 12, 48), neonTrimMat)
  );
  coreGroup.add(gyroRing2);

  // 4. Floating Profiled Shoulder Pauldrons
  const pauldronShape = new THREE.Shape();
  pauldronShape.moveTo(0, -0.02);
  pauldronShape.lineTo(0.14, 0.03);
  pauldronShape.lineTo(0.19, -0.05);
  pauldronShape.lineTo(0.11, -0.10);
  pauldronShape.lineTo(-0.02, -0.07);
  pauldronShape.closePath();

  const pauldronGeo = new THREE.ExtrudeGeometry(pauldronShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.012,
    bevelThickness: 0.012,
  });
  pauldronGeo.translate(0, 0, -0.055);

  const pauldrons: Array<{ group: THREE.Group; side: number }> = [];
  [-1, 1].forEach((side) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(side * 0.28, 0.19, 0.01);
    const shield = new THREE.Mesh(pauldronGeo, obsidianMat);
    shield.scale.x = side;
    shield.rotation.z = side * -0.14;
    pGroup.add(shield);

    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.014, 0.10),
      titaniumMat
    );
    ridge.position.set(side * 0.08, 0.032, 0);
    ridge.rotation.z = side * -0.22;
    pGroup.add(ridge);

    const pNeon = new THREE.Mesh(
      new THREE.BoxGeometry(0.10, 0.007, 0.012),
      neonTrimMat
    );
    pNeon.position.set(side * 0.085, 0.015, 0.068);
    pNeon.rotation.z = side * -0.22;
    pGroup.add(pNeon);

    chassisGroup.add(pGroup);
    pauldrons.push({ group: pGroup, side });
  });

  // 5. Articulated Arms + Floating Magnetic Conductor Hands
  interface ArmRig {
    side: number;
    armPivot: THREE.Group;
    forearmPivot: THREE.Group;
    handGroup: THREE.Group;
    claws: THREE.Group[];
  }
  const armRigs: ArmRig[] = [];

  [-1, 1].forEach((side) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.24, 0.13, 0.02);

    const shoulderJoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.044, 16, 16),
      titaniumMat
    );
    armPivot.add(shoulderJoint);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.024, 0.18, 8),
      obsidianMat
    );
    upperArm.position.set(side * 0.03, -0.09, 0.03);
    upperArm.rotation.z = side * 0.22;
    upperArm.rotation.x = 0.25;
    armPivot.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(side * 0.055, -0.17, 0.065);
    armPivot.add(forearmPivot);

    const elbowJoint = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.048, 16),
      titaniumMat
    );
    elbowJoint.rotation.z = Math.PI / 2;
    forearmPivot.add(elbowJoint);

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.017, 0.18, 8),
      obsidianMat
    );
    forearm.position.set(side * -0.015, -0.03, 0.085);
    forearm.rotation.x = Math.PI / 2.35;
    forearmPivot.add(forearm);

    const wristCuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.022, 0.005, 10, 24),
      titaniumMat
    );
    wristCuff.position.set(side * -0.028, -0.052, 0.168);
    wristCuff.rotation.x = 0.2;
    forearmPivot.add(wristCuff);

    // Detached Floating Magnetic Hand / Conductor Claw
    const handGroup = new THREE.Group();
    handGroup.position.set(side * -0.032, -0.058, 0.22);
    forearmPivot.add(handGroup);

    const magCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.019, 16, 16),
      neonTrimMat
    );
    handGroup.add(magCore);

    const magHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.034, 0.003, 8, 28),
      titaniumMat
    );
    handGroup.add(magHalo);

    const claws: THREE.Group[] = [];
    for (let c = 0; c < 3; c++) {
      const clawOrbit = new THREE.Group();
      const angle = (c / 3) * Math.PI * 2 + (side > 0 ? 0.3 : -0.3);
      clawOrbit.rotation.z = angle;

      const blade = new THREE.Mesh(
        new THREE.ConeGeometry(0.0085, 0.056, 4),
        obsidianMat
      );
      blade.position.set(0, 0.036, 0.024);
      blade.rotation.x = Math.PI / 2.2;
      clawOrbit.add(blade);

      const knuckle = new THREE.Mesh(
        new THREE.BoxGeometry(0.011, 0.014, 0.016),
        titaniumMat
      );
      knuckle.position.set(0, 0.036, 0.004);
      clawOrbit.add(knuckle);

      handGroup.add(clawOrbit);
      claws.push(clawOrbit);
    }

    chassisGroup.add(armPivot);
    armRigs.push({ side, armPivot, forearmPivot, handGroup, claws });
  });

  // 6. Aerodynamic Head & Expressive Optical Visor
  const headUnit = new THREE.Group();
  headUnit.position.set(0, 0.39, 0.035);
  chassisGroup.add(headUnit);

  const neckCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.068, 0.09, 16),
    innerFrameMat
  );
  neckCollar.position.set(0, -0.10, -0.01);
  headUnit.add(neckCollar);

  const helmetTilt = new THREE.Group();
  helmetTilt.rotation.x = 0.12; // Sleek aerodynamic forward tilt
  headUnit.add(helmetTilt);

  const cranium = new THREE.Mesh(
    new THREE.SphereGeometry(0.20, 36, 28),
    obsidianMat
  );
  cranium.scale.set(1.06, 0.82, 1.24);
  helmetTilt.add(cranium);

  // Titanium central crown spine
  const crownSpine = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.04, 0.34),
    titaniumMat
  );
  crownSpine.position.set(0, 0.145, -0.02);
  crownSpine.rotation.x = 0.08;
  helmetTilt.add(crownSpine);

  // Panoramic curved black glass visor (smoked reflective glass)
  const visorGeo = new THREE.SphereGeometry(
    0.206,
    40,
    24,
    -Math.PI * 0.43,
    Math.PI * 0.86,
    Math.PI * 0.34,
    Math.PI * 0.28
  );
  const visorShield = new THREE.Mesh(visorGeo, visorMat);
  visorShield.rotation.y = Math.PI / 2;
  visorShield.scale.set(1.24, 0.82, 1.06);
  visorShield.renderOrder = 2;
  helmetTilt.add(visorShield);

  // Visor brow neon trim
  const visorBrowTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.185, 0.004, 8, 36, Math.PI * 0.82),
    neonTrimMat
  );
  visorBrowTrim.rotation.x = Math.PI / 2 - 0.15;
  visorBrowTrim.rotation.z = Math.PI * 0.09;
  visorBrowTrim.position.set(0, 0.052, 0.055);
  helmetTilt.add(visorBrowTrim);

  // High-precision optical sensor inside visor
  const opticGroup = new THREE.Group();
  opticGroup.position.set(0, 0.005, 0.215);
  helmetTilt.add(opticGroup);

  const opticFocalRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.056, 0.0075, 16, 40),
    titaniumMat
  );
  opticFocalRing.renderOrder = 1;
  opticGroup.add(opticFocalRing);

  const opticInnerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.038, 0.004, 12, 32),
    titaniumMat
  );
  opticInnerRing.position.z = 0.004;
  opticInnerRing.renderOrder = 1;
  opticGroup.add(opticInnerRing);

  const opticCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.029, 24, 24),
    opticCoreMat
  );
  opticCore.scale.set(1, 1, 0.45);
  opticCore.position.z = 0.005;
  opticCore.renderOrder = 1;
  opticGroup.add(opticCore);

  // 2 Swept-back profiled sensor fins with micro-LED tips
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(-0.02, 0.16);
  finShape.lineTo(-0.14, 0.21);
  finShape.lineTo(-0.07, 0.04);
  finShape.closePath();

  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.003,
    bevelThickness: 0.003,
  });
  finGeo.rotateY(Math.PI / 2);

  const finLeds: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    const finWrap = new THREE.Group();
    finWrap.position.set(side * 0.155, 0.085, -0.02);
    finWrap.rotation.z = side * -0.24;

    const finMesh = new THREE.Mesh(finGeo, obsidianMat);
    finWrap.add(finMesh);

    const finLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 12, 12),
      neonTrimMat
    );
    finLed.position.set(0.006, 0.21, -0.14);
    finWrap.add(finLed);
    finLeds.push(finLed);

    helmetTilt.add(finWrap);
  });

  // 7. Dual Vector Ion Thrusters with Concentric Pulsing Plasma Rings
  const thrusterRings: Array<{ ring: THREE.Mesh; baseScale: number; phase: number }> = [];
  const thrusterHalos: THREE.Sprite[] = [];

  [-1, 1].forEach((side, tIdx) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(side * 0.155, -0.19, -0.19);
    tGroup.rotation.x = -0.46;
    tGroup.rotation.z = side * 0.14;

    const cowlPts = [
      new THREE.Vector2(0.044, 0.09),
      new THREE.Vector2(0.062, 0.04),
      new THREE.Vector2(0.072, -0.05),
      new THREE.Vector2(0.056, -0.09),
      new THREE.Vector2(0.044, -0.09),
    ];
    tGroup.add(new THREE.Mesh(new THREE.LatheGeometry(cowlPts, 20), obsidianMat));

    const nozzleTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.057, 0.0045, 10, 32),
      titaniumMat
    );
    nozzleTrim.rotation.x = Math.PI / 2;
    nozzleTrim.position.y = -0.09;
    tGroup.add(nozzleTrim);

    const innerNeonCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.044, 0.0035, 10, 28),
      neonTrimMat
    );
    innerNeonCollar.rotation.x = Math.PI / 2;
    innerNeonCollar.position.y = -0.088;
    tGroup.add(innerNeonCollar);

    // Concentric pulsing plasma rings
    [
      { r: 0.050, y: -0.135, phase: tIdx * 1.4 },
      { r: 0.032, y: -0.195, phase: tIdx * 1.4 + 1.8 },
    ].forEach((cfg) => {
      const pRing = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.r, 0.004, 10, 32),
        plasmaRingMat
      );
      pRing.rotation.x = Math.PI / 2;
      pRing.position.y = cfg.y;
      tGroup.add(pRing);
      thrusterRings.push({ ring: pRing, baseScale: 1, phase: cfg.phase });
    });

    const exhaustSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.haloTexture,
        color: initialTheme.rimHex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    exhaustSprite.position.y = -0.14;
    exhaustSprite.scale.set(0.22, 0.26, 1);
    tGroup.add(exhaustSprite);
    thrusterHalos.push(exhaustSprite);

    chassisGroup.add(tGroup);
  });

  // 8. Pooled Micro-Particle Wake Emitter (in Universe space)
  const MAX_WAKE = 96;
  const wakePos = new Float32Array(MAX_WAKE * 3);
  const wakeSize = new Float32Array(MAX_WAKE);
  const wakeAlpha = new Float32Array(MAX_WAKE);
  const wakeLife = new Float32Array(MAX_WAKE);
  const wakeMaxLife = new Float32Array(MAX_WAKE);
  const wakeVel = new Float32Array(MAX_WAKE * 3);

  const wakeGeo = new THREE.BufferGeometry();
  const wakePosAttr = new THREE.BufferAttribute(wakePos, 3);
  wakePosAttr.setUsage(THREE.DynamicDrawUsage);
  const wakeSizeAttr = new THREE.BufferAttribute(wakeSize, 1);
  wakeSizeAttr.setUsage(THREE.DynamicDrawUsage);
  const wakeAlphaAttr = new THREE.BufferAttribute(wakeAlpha, 1);
  wakeAlphaAttr.setUsage(THREE.DynamicDrawUsage);

  wakeGeo.setAttribute('position', wakePosAttr);
  wakeGeo.setAttribute('aSize', wakeSizeAttr);
  wakeGeo.setAttribute('aAlpha', wakeAlphaAttr);

  const wakeShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(initialTheme.rimHex) },
      uTexture: { value: textures.haloTexture },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (280.0 / max(-mvPosition.z, 0.1));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform sampler2D uTexture;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uTexture, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a < 0.005) discard;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), tex.r * 0.35), a);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const particlePoints = new THREE.Points(wakeGeo, wakeShaderMat);
  particlePoints.frustumCulled = false;
  let wakeCursor = 0;
  let wakeSpawnAccum = 0;

  // 9. Holographic Scan Beam (in Universe space, dynamically aimed visor -> target)
  const beamPivot = new THREE.Group();

  // Soft volumetric cone along +Z (0 = narrow visor apex, 1 = wide target base)
  const outerBeamGeo = new THREE.CylinderGeometry(0.34, 0.032, 1, 32, 1, true);
  outerBeamGeo.translate(0, 0.5, 0);
  outerBeamGeo.rotateX(Math.PI / 2);

  const outerBeamMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(initialTheme.hex) },
      uOpacity: { value: 0.26 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float axial = smoothstep(0.0, 0.14, vUv.y) * smoothstep(0.0, 0.85, 1.0 - vUv.y);
        gl_FragColor = vec4(uColor, uOpacity * axial);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerBeam = new THREE.Mesh(outerBeamGeo, outerBeamMat);
  beamPivot.add(outerBeam);

  // Crisp central laser ray
  const innerBeamGeo = new THREE.CylinderGeometry(0.014, 0.008, 1, 16, 1, true);
  innerBeamGeo.translate(0, 0.5, 0);
  innerBeamGeo.rotateX(Math.PI / 2);
  const innerBeamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const innerBeam = new THREE.Mesh(innerBeamGeo, innerBeamMat);
  beamPivot.add(innerBeam);

  // 3 Holographic scan rings gliding visor -> target
  const holoRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }> = [];
  for (let r = 0; r < 3; r++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: initialTheme.hex,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const rMesh = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 10, 48), rMat);
    beamPivot.add(rMesh);
    holoRings.push({ mesh: rMesh, mat: rMat, phase: r / 3 });
  }

  // --- Pre-allocated scratch helpers (zero GC inside render loop) ---
  const _prevRobotPos = new THREE.Vector3();
  const _desiredPos = new THREE.Vector3();
  const _velocity = new THREE.Vector3();
  const _localVel = new THREE.Vector3();
  const _invQuat = new THREE.Quaternion();
  const _visorWorld = new THREE.Vector3();
  const _visorLocal = new THREE.Vector3();
  const _emitWorld = new THREE.Vector3();
  const _emitLocal = new THREE.Vector3();
  let hasPrevPos = false;

  function setBeamAccent(hex: number) {
    outerBeamMat.uniforms.uColor.value.setHex(hex);
    opticCoreMat.emissive.setHex(hex);
    holoRings.forEach((hr) => hr.mat.color.setHex(hex));
  }

  function applyTheme(theme: MaestroThemeConfig) {
    coreGlowMat.emissive.setHex(theme.hex);
    neonTrimMat.color.setHex(theme.rimHex);
    neonTrimMat.emissive.setHex(theme.hex);
    plasmaRingMat.color.setHex(theme.rimHex);
    antigravHaloMat.color.setHex(theme.hex);
    wakeShaderMat.uniforms.uColor.value.setHex(theme.rimHex);
    thrusterHalos.forEach((sp) => sp.material.color.setHex(theme.rimHex));
    setBeamAccent(theme.hex);
  }

  function spawnWakeParticle(x: number, y: number, z: number, speed: number) {
    const idx = wakeCursor;
    wakeCursor = (wakeCursor + 1) % MAX_WAKE;

    const i3 = idx * 3;
    wakePos[i3] = x + (Math.random() - 0.5) * 0.04;
    wakePos[i3 + 1] = y + (Math.random() - 0.5) * 0.04;
    wakePos[i3 + 2] = z + (Math.random() - 0.5) * 0.04;

    wakeVel[i3] = -_velocity.x * 0.18 + (Math.random() - 0.5) * 0.14;
    wakeVel[i3 + 1] = -0.22 - Math.random() * 0.18;
    wakeVel[i3 + 2] = -_velocity.z * 0.18 + (Math.random() - 0.5) * 0.14;

    wakeLife[idx] = 0.001;
    wakeMaxLife[idx] = 0.45 + Math.min(0.35, speed * 0.08);
    wakeSize[idx] = 0.09 + Math.min(0.08, speed * 0.02);
    wakeAlpha[idx] = 0.78;
  }

  function update({
    dt,
    elapsed,
    targetLocalPos,
    targetWorldPos,
    hoverOffset,
    scanPulseActive,
    effectsEnabled,
    isAiActive,
  }: {
    dt: number;
    elapsed: number;
    targetLocalPos: THREE.Vector3;
    targetWorldPos: THREE.Vector3;
    hoverOffset: THREE.Vector3;
    scanPulseActive: boolean;
    effectsEnabled: boolean;
    isAiActive: boolean;
  }) {
    // 1. Flight motion & velocity computation
    _desiredPos.copy(targetLocalPos).add(hoverOffset);
    _desiredPos.y += Math.sin(elapsed * 2.2) * 0.045;

    if (!hasPrevPos) {
      _prevRobotPos.copy(_desiredPos);
      root.position.copy(_desiredPos);
      hasPrevPos = true;
    } else {
      _prevRobotPos.copy(root.position);
      root.position.lerp(_desiredPos, 1 - Math.exp(-5.0 * dt));
    }

    const invDt = dt > 0.0001 ? 1 / dt : 60;
    _velocity.copy(root.position).sub(_prevRobotPos).multiplyScalar(invDt);
    const speed = _velocity.length();

    // Aim robot root +Z cleanly toward target orb in world space
    root.lookAt(targetWorldPos);

    // 2. Natural Banking (Roll) & Pitching from local velocity
    _invQuat.copy(root.quaternion).invert();
    _localVel.copy(_velocity).applyQuaternion(_invQuat);

    const targetRoll = THREE.MathUtils.clamp(-_localVel.x * 0.16, -0.42, 0.42);
    const targetPitch = THREE.MathUtils.clamp(
      _localVel.z * 0.11 - _localVel.y * 0.09,
      -0.32,
      0.34
    );
    chassisGroup.rotation.z = THREE.MathUtils.damp(
      chassisGroup.rotation.z,
      targetRoll + Math.sin(elapsed * 1.1) * 0.025,
      6.0,
      dt
    );
    chassisGroup.rotation.x = THREE.MathUtils.damp(
      chassisGroup.rotation.x,
      targetPitch,
      6.0,
      dt
    );

    // 3. Subtle head micro-tracking & expressive optical sensor
    headUnit.rotation.y = Math.sin(elapsed * 0.9) * 0.06;
    headUnit.rotation.z = Math.cos(elapsed * 0.7) * 0.03;

    const activityBoost = scanPulseActive ? 1.0 : isAiActive ? 0.65 : 0.0;
    const pulseFreq = scanPulseActive ? 10.5 : isAiActive ? 5.5 : 2.6;
    const irisScale =
      1.0 +
      activityBoost * 0.28 +
      Math.sin(elapsed * pulseFreq) * (0.08 + activityBoost * 0.14);
    opticCore.scale.set(irisScale, irisScale, 0.45);
    opticCoreMat.emissiveIntensity =
      3.1 + activityBoost * 1.9 + Math.sin(elapsed * pulseFreq) * 0.65;

    // 4. Counter-rotating Gyroscopic Energy Core
    gyroRing1.rotation.y += dt * (1.7 + activityBoost * 1.5);
    gyroRing1.rotation.x += dt * 0.55;
    gyroRing2.rotation.y -= dt * (2.2 + activityBoost * 1.8);
    gyroRing2.rotation.z -= dt * 0.45;
    coreGlowMat.emissiveIntensity = 2.6 + Math.sin(elapsed * 3.4) * 0.45 + activityBoost;

    // 5. Floating Pauldrons & Orchestra-Conductor Arm/Hand Gestures
    for (let i = 0; i < pauldrons.length; i++) {
      const p = pauldrons[i];
      p.group.position.y = 0.19 + Math.sin(elapsed * 2.4 + p.side) * 0.007;
    }

    for (let i = 0; i < armRigs.length; i++) {
      const rig = armRigs[i];
      const tempo = 1.65 + activityBoost * 0.9;
      const phase = elapsed * tempo + (rig.side > 0 ? 0 : Math.PI * 0.85);
      rig.armPivot.rotation.x = -0.18 + Math.sin(phase) * 0.12;
      rig.armPivot.rotation.z = rig.side * (0.06 + Math.cos(phase * 0.8) * 0.05);
      rig.forearmPivot.rotation.x = -0.12 + Math.cos(phase) * 0.14;

      rig.handGroup.position.y = -0.058 + Math.sin(phase * 1.3) * 0.008;
      rig.handGroup.rotation.z += dt * rig.side * 0.9;

      for (let c = 0; c < rig.claws.length; c++) {
        const claw = rig.claws[c];
        claw.rotation.x = Math.sin(elapsed * 3.2 + c * 1.2 + rig.side) * 0.18;
      }
    }

    // 6. Thruster Plasma Rings & Anti-Gravity Base Halo
    const thrustBoost = Math.min(0.6, speed * 0.15);
    for (let i = 0; i < thrusterRings.length; i++) {
      const tr = thrusterRings[i];
      const wave = (Math.sin(elapsed * 14 + tr.phase) + 1) * 0.5;
      const s = 0.85 + wave * (0.34 + thrustBoost);
      tr.ring.scale.set(s, s, 1);
    }
    for (let i = 0; i < thrusterHalos.length; i++) {
      const sp = thrusterHalos[i];
      const flicker = 0.88 + Math.sin(elapsed * 18 + i) * 0.14 + thrustBoost;
      sp.scale.set(0.20 * flicker, 0.28 * flicker, 1);
    }
    antigravHaloMat.opacity = 0.34 + Math.sin(elapsed * 3.0) * 0.08 + thrustBoost * 0.25;
    const haloScale = 0.94 + Math.sin(elapsed * 3.0) * 0.06;
    antigravHalo.scale.set(haloScale, haloScale, 1);

    // 7. Particle Wake Emission & Pool Update
    if (effectsEnabled) {
      const spawnRate = speed > 0.12 ? Math.min(48, 12 + speed * 14) : 5;
      wakeSpawnAccum += dt * spawnRate;
      const parentUniverse = root.parent;
      if (wakeSpawnAccum >= 1 && parentUniverse) {
        const count = Math.min(3, Math.floor(wakeSpawnAccum));
        wakeSpawnAccum -= count;
        for (let s = 0; s < count; s++) {
          const sideSign = (wakeCursor % 2 === 0 ? -1 : 1) * 0.155;
          _emitLocal.set(sideSign, -0.34, -0.25);
          root.localToWorld(_emitLocal);
          parentUniverse.worldToLocal(_emitLocal);
          spawnWakeParticle(_emitLocal.x, _emitLocal.y, _emitLocal.z, speed);
        }
      }
    }

    let anyWakeAlive = false;
    for (let i = 0; i < MAX_WAKE; i++) {
      const l = wakeLife[i];
      if (l <= 0) continue;
      const nextL = l + dt;
      const maxL = wakeMaxLife[i];
      if (nextL >= maxL) {
        wakeLife[i] = 0;
        wakeAlpha[i] = 0;
        wakeSize[i] = 0;
      } else {
        anyWakeAlive = true;
        wakeLife[i] = nextL;
        const t = nextL / maxL;
        const i3 = i * 3;
        wakePos[i3] += wakeVel[i3] * dt;
        wakePos[i3 + 1] += wakeVel[i3 + 1] * dt;
        wakePos[i3 + 2] += wakeVel[i3 + 2] * dt;
        wakeAlpha[i] = (1 - t) * (1 - t) * (effectsEnabled ? 0.75 : 0.25);
        wakeSize[i] = (0.095 - t * 0.065);
      }
    }
    if (anyWakeAlive || effectsEnabled) {
      wakePosAttr.needsUpdate = true;
      wakeSizeAttr.needsUpdate = true;
      wakeAlphaAttr.needsUpdate = true;
    }

    // 8. Holographic Scan Beam + 3 Gliding Holographic Rings
    const parentUniverse = root.parent;
    if (parentUniverse) {
      opticCore.getWorldPosition(_visorWorld);
      _visorLocal.copy(_visorWorld);
      parentUniverse.worldToLocal(_visorLocal);
      beamPivot.position.copy(_visorLocal);
      beamPivot.lookAt(targetWorldPos);

      _emitWorld.copy(targetWorldPos);
      parentUniverse.worldToLocal(_emitWorld);
      const beamDist = Math.max(0.4, _visorLocal.distanceTo(_emitWorld));

      outerBeam.scale.set(1, 1, beamDist);
      innerBeam.scale.set(1, 1, beamDist);
      outerBeamMat.uniforms.uOpacity.value =
        (scanPulseActive ? 0.34 : 0.21) + Math.sin(elapsed * 5.2) * 0.04;
      innerBeamMat.opacity = scanPulseActive ? 0.85 : 0.56;

      for (let r = 0; r < holoRings.length; r++) {
        const hr = holoRings[r];
        if (!effectsEnabled) {
          hr.mesh.visible = false;
          continue;
        }
        hr.mesh.visible = true;
        const speedMult = scanPulseActive ? 0.85 : 0.48;
        const prog = (elapsed * speedMult + hr.phase) % 1;
        const z = (0.1 + prog * 0.84) * beamDist;
        const ringRadius = 0.045 + prog * 0.26;
        hr.mesh.position.z = z;
        hr.mesh.scale.set(ringRadius, ringRadius, 1);
        const fade = Math.sin(prog * Math.PI);
        hr.mat.opacity = fade * (scanPulseActive ? 0.92 : 0.68);
      }
    }
  }

  function dispose() {
    root.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Sprite) {
        if ('geometry' in child && child.geometry) {
          child.geometry.dispose();
        }
        const m = child.material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else m?.dispose();
      }
    });
    beamPivot.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry?.dispose();
        const m = child.material;
        if (Array.isArray(m)) m.forEach((mat) => mat.dispose());
        else m?.dispose();
      }
    });
    wakeGeo.dispose();
    wakeShaderMat.dispose();
    textures.dispose();
  }

  return {
    root,
    chassisGroup,
    headUnit,
    opticCore,
    beamPivot,
    particlePoints,
    applyTheme,
    setScanColor: setBeamAccent,
    update,
    dispose,
  };
}
