import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from "@pixiv/three-vrm";
import {
  AetherActivityState,
  AnimationSettingsState,
  HologramCameraPreset,
  HologramExpression,
} from "../types/aether";
import {
  DEFAULT_ANIMATION_SETTINGS,
  detectSoftwareWebGL,
  getHologramStateParams,
  mapActivityAndTextToExpression,
  resolveAnimationBudget,
} from "../utils/aether3dAnimation";
import { AerisSpatialState } from "../utils/aerisVoiceCommands";
import { StoredAerisModel, StoredCoreVisual } from "../utils/assetStorage";
import type { AerisHologramAttachment } from "../utils/hologramAttachment";
import {
  DEFAULT_THREE_PARAMS,
  buildParametric3DAsset,
  disposeObject3D,
} from "../utils/threeAssetGenerator";
import {
  type AutoChoreographyFrame,
  type HologramLayerState,
  sampleAutoChoreography,
  sampleHologramPalette,
} from "../utils/hologramTheme";

interface AerisHologram3DProps {
  activity: AetherActivityState;
  expression?: HologramExpression;
  speechAmplitude: number;
  aerisState: AerisSpatialState;
  autoOrbit: boolean;
  cameraPreset?: HologramCameraPreset;
  resetSignal?: number;
  customModel: StoredAerisModel | null;
  customCoreVisual?: StoredCoreVisual | null;
  attachedHologram?: AerisHologramAttachment | null;
  animationSettings?: AnimationSettingsState;
  hologramLayer?: HologramLayerState;
  onModelStatusChange?: (status: {
    loadedType: "procedural" | "vrm" | "glb" | "image";
    modelName: string;
    error?: string;
  }) => void;
}

interface CoreArcLine {
  line: THREE.Line;
  positions: Float32Array;
  mat: THREE.LineBasicMaterial;
  baseRadius: number;
  phaseOffset: number;
  tiltX: number;
  tiltZ: number;
}

interface HoloUniformTarget {
  uTime: { value: number };
  uAmp: { value: number };
  uAppear: { value: number };
}

interface ProceduralRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftEye: THREE.Mesh;
  rightEye: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  eyeMat: THREE.MeshBasicMaterial;
  mouthMesh: THREE.Mesh;
  mouthMat: THREE.MeshBasicMaterial;
  haloGroup: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftWingFeathers: THREE.Mesh[];
  rightWingFeathers: THREE.Mesh[];
  leftWingFeatherBaseRotZ: number[];
  rightWingFeatherBaseRotZ: number[];
  leftWingAuraMat: THREE.MeshBasicMaterial;
  rightWingAuraMat: THREE.MeshBasicMaterial;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  hairBackGroup: THREE.Group;
  backHairStrands: THREE.Mesh[];
  backHairBaseRotX: number[];
  crystalRingGroup: THREE.Group;
  crystalShardMats: THREE.MeshPhysicalMaterial[];
  hologramUniforms: HoloUniformTarget[];
  particlePoints: THREE.Points;
  particleGeo: THREE.BufferGeometry;
  particleMat: THREE.PointsMaterial;
  particleTex: THREE.CanvasTexture;
  coreGroup: THREE.Group;
  coreRings: THREE.Mesh[];
  coreRingMats: THREE.MeshBasicMaterial[];
  coreInnerOrb: THREE.Mesh;
  coreOrbMat: THREE.MeshStandardMaterial;
  coreShellMesh: THREE.Mesh;
  coreShellMat: THREE.MeshBasicMaterial;
  coreArcLines: CoreArcLine[];
  beamMesh: THREE.Mesh;
  beamMat: THREE.ShaderMaterial;
  scanSweepRing: THREE.Mesh;
  scanSweepMat: THREE.MeshBasicMaterial;
  floorProjectionRing: THREE.Mesh;
  floorProjectionMat: THREE.MeshBasicMaterial;
  floorOuterRing: THREE.Mesh;
  floorOuterMat: THREE.MeshBasicMaterial;
  reticleDisc: THREE.Mesh;
  reticleTex: THREE.CanvasTexture;
  upwardBolts: Array<{
    line: THREE.Line;
    positions: Float32Array;
    mat: THREE.LineBasicMaterial;
    angle: number;
    phase: number;
  }>;
}

function createHoloParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
    grad.addColorStop(0.32, "rgba(224, 242, 254, 0.88)");
    grad.addColorStop(0.68, "rgba(167, 139, 250, 0.32)");
    grad.addColorStop(1.0, "rgba(2, 6, 23, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function applyHologramShaderEffect(
  mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  uniformTargets: HoloUniformTarget[],
  tintHex = 0x38bdf8,
  rimStrength = 0.78,
  spectrumSecondaryHex = 0xc084fc
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHoloTime = { value: 0 };
    shader.uniforms.uHoloAmp = { value: 0 };
    shader.uniforms.uHoloAppear = { value: 1 };
    shader.uniforms.uHoloTint = { value: new THREE.Color(tintHex) };
    shader.uniforms.uHoloSpectrum = { value: new THREE.Color(spectrumSecondaryHex) };
    shader.uniforms.uRimStrength = { value: rimStrength };

    uniformTargets.push({
      uTime: shader.uniforms.uHoloTime,
      uAmp: shader.uniforms.uHoloAmp,
      uAppear: shader.uniforms.uHoloAppear,
    });

    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      `#include <common>
      varying vec3 vHoloWorldPos;
      varying vec3 vHoloWorldNormal;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vHoloWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vHoloWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>
      uniform float uHoloTime;
      uniform float uHoloAmp;
      uniform float uHoloAppear;
      uniform vec3 uHoloTint;
      uniform vec3 uHoloSpectrum;
      uniform float uRimStrength;
      varying vec3 vHoloWorldPos;
      varying vec3 vHoloWorldNormal;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `
      vec3 holoViewDir = normalize(cameraPosition - vHoloWorldPos);
      float fresnel = pow(1.0 - clamp(abs(dot(holoViewDir, normalize(vHoloWorldNormal))), 0.0, 1.0), 2.15);
      float spectrumWave = 0.5 + 0.5 * sin(vHoloWorldPos.y * 5.2 - uHoloTime * 2.4 + vHoloWorldPos.x * 3.1);
      vec3 pinkAccent = vec3(0.95, 0.44, 0.78);
      vec3 iriColor = mix(uHoloTint, uHoloSpectrum, spectrumWave * 0.72);
      iriColor = mix(iriColor, pinkAccent, pow(spectrumWave, 3.0) * 0.34);
      float scan = 0.89 + 0.08 * sin(vHoloWorldPos.y * 52.0 - uHoloTime * 5.2) + 0.03 * sin(vHoloWorldPos.y * 130.0 + uHoloTime * 11.0);
      float pulse = 1.0 + uHoloAmp * 0.68;
      float sweepBand = exp(-pow((vHoloWorldPos.y - (-1.15 + uHoloAppear * 2.5)) * 7.5, 2.0));
      float rimCrisp = pow(fresnel, 1.35);
      gl_FragColor.rgb += iriColor * fresnel * uRimStrength * pulse;
      gl_FragColor.rgb += vec3(0.88, 0.96, 1.0) * rimCrisp * (uRimStrength * 0.34) * pulse;
      gl_FragColor.rgb += iriColor * sweepBand * (1.0 - uHoloAppear) * 1.15;
      gl_FragColor.rgb *= mix(0.95, 1.09, scan);
      #include <dithering_fragment>
      `
    );
  };
  mat.customProgramCacheKey = () =>
    `aeris-holo-v3-${tintHex}-${rimStrength}-${spectrumSecondaryHex}`;
}

function createNormalizedFeatherGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.55, 0.35, 0.25, 0.82);
  shape.lineTo(0, 1);
  shape.lineTo(-0.25, 0.82);
  shape.quadraticCurveTo(-0.55, 0.35, 0, 0);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geom.translate(0, 0, -0.006);
  return geom;
}

function createScaledFeatherMesh(
  sharedGeo: THREE.ExtrudeGeometry,
  length: number,
  width: number,
  mat: THREE.Material
): THREE.Mesh {
  const mesh = new THREE.Mesh(sharedGeo, mat);
  mesh.scale.set(width, length, 1);
  return mesh;
}

function buildProceduralAerisScene(): ProceduralRig {
  const root = new THREE.Group();
  const hologramUniforms: HoloUniformTarget[] = [];
  const sharedFeatherGeo = createNormalizedFeatherGeometry();

  // Shared calibrated PBR holographic materials (iconic AERIS silver/obsidian/sapphire + multi-spectrum iridescence)
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe2ecfb,
    roughness: 0.42,
    metalness: 0.06,
    emissive: 0x0f2547,
    emissiveIntensity: 0.24,
  });
  applyHologramShaderEffect(skinMat, hologramUniforms, 0x7dd3fc, 0.38, 0xc084fc);

  const silverHairMat = new THREE.MeshStandardMaterial({
    color: 0xd4e6fe,
    roughness: 0.28,
    metalness: 0.28,
    emissive: 0x1e3a8a,
    emissiveIntensity: 0.22,
  });
  applyHologramShaderEffect(silverHairMat, hologramUniforms, 0x93c5fd, 0.68, 0xc084fc);

  const obsidianHairMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.3,
    metalness: 0.42,
    emissive: 0x1e1b4b,
    emissiveIntensity: 0.34,
  });
  applyHologramShaderEffect(obsidianHairMat, hologramUniforms, 0x38bdf8, 0.74, 0xe879f9);

  const dressDarkMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d1a,
    roughness: 0.22,
    metalness: 0.55,
    clearcoat: 0.75,
    clearcoatRoughness: 0.16,
    iridescence: 0.42,
    emissive: 0x082f49,
    emissiveIntensity: 0.36,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
  });
  applyHologramShaderEffect(dressDarkMat, hologramUniforms, 0x38bdf8, 0.88, 0xa855f7);

  const dressTrimMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    roughness: 0.2,
    metalness: 0.68,
    transparent: true,
    opacity: 0.9,
    emissive: 0x60a5fa,
    emissiveIntensity: 0.46,
    side: THREE.DoubleSide,
  });
  applyHologramShaderEffect(dressTrimMat, hologramUniforms, 0xbae6fd, 0.92, 0xf472b6);

  const sapphireMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.35,
    roughness: 0.08,
    metalness: 0.32,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    iridescence: 1.0,
    iridescenceIOR: 1.65,
    transparent: true,
    opacity: 0.84,
  });

  const featherMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.3,
    metalness: 0.18,
    transparent: true,
    opacity: 0.88,
    emissive: 0x2563eb,
    emissiveIntensity: 0.28,
    side: THREE.DoubleSide,
  });
  applyHologramShaderEffect(featherMat, hologramUniforms, 0x7dd3fc, 0.78, 0xc084fc);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0284c7 });
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x0369a1 });

  // 1. Integrated AETHER Core Projector Base (always visible beneath & around AERIS from 360°)
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, -1.08, 0);

  // Removed the solid white sphere beneath AERIS; use a sleek flat concentric luminous emitter aperture instead.
  const coreOrbGeo = new THREE.RingGeometry(0.16, 0.28, 48);
  const coreOrbMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.35,
    roughness: 0.2,
    metalness: 0.3,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreInnerOrb = new THREE.Mesh(coreOrbGeo, coreOrbMat);
  coreInnerOrb.rotation.x = -Math.PI / 2;
  coreInnerOrb.position.y = -0.015;
  coreInnerOrb.visible = false;
  coreGroup.add(coreInnerOrb);

  // Sleek low-profile holographic emitter aperture rings (no round ball silhouette)
  const shellGeo = new THREE.TorusGeometry(0.34, 0.008, 12, 64);
  const shellMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreShellMesh = new THREE.Mesh(shellGeo, shellMat);
  coreShellMesh.rotation.x = Math.PI / 2;
  coreShellMesh.position.y = 0.01;
  coreGroup.add(coreShellMesh);

  const coreRings: THREE.Mesh[] = [];
  const coreRingMats: THREE.MeshBasicMaterial[] = [];
  const ringConfigs = [
    { radius: 0.56, tube: 0.012, color: 0xffffff, opacity: 0.9, tiltX: Math.PI / 2, tiltZ: 0 },
    { radius: 0.82, tube: 0.011, color: 0x38bdf8, opacity: 0.82, tiltX: Math.PI / 2 + 0.06, tiltZ: 0.08 },
    { radius: 1.08, tube: 0.009, color: 0x60a5fa, opacity: 0.65, tiltX: Math.PI / 2 - 0.05, tiltZ: -0.06 },
    { radius: 1.34, tube: 0.008, color: 0xbae6fd, opacity: 0.45, tiltX: Math.PI / 2, tiltZ: 0.04 },
  ];
  for (const cfg of ringConfigs) {
    const rGeo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 14, 96);
    const rMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: cfg.opacity,
    });
    const ring = new THREE.Mesh(rGeo, rMat);
    ring.rotation.set(cfg.tiltX, 0, cfg.tiltZ);
    coreGroup.add(ring);
    coreRings.push(ring);
    coreRingMats.push(rMat);
  }

  // Dynamic plasma electrical arc loops around the AETHER Core (zero-allocation Float32Arrays)
  const coreArcLines: CoreArcLine[] = [];
  const arcSegments = 48;
  const arcConfigs = [
    { baseRadius: 0.37, phaseOffset: 0.0, tiltX: 0.45, tiltZ: 0.35, color: 0xbae6fd },
    { baseRadius: 0.42, phaseOffset: 2.1, tiltX: -0.62, tiltZ: 0.78, color: 0x38bdf8 },
    { baseRadius: 0.47, phaseOffset: 4.2, tiltX: 0.85, tiltZ: -0.55, color: 0x93c5fd },
  ];
  for (const arcCfg of arcConfigs) {
    const positions = new Float32Array((arcSegments + 1) * 3);
    for (let s = 0; s <= arcSegments; s++) {
      const a = (s / arcSegments) * Math.PI * 2;
      positions[s * 3] = Math.cos(a) * arcCfg.baseRadius;
      positions[s * 3 + 1] = 0;
      positions[s * 3 + 2] = Math.sin(a) * arcCfg.baseRadius;
    }
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const arcMat = new THREE.LineBasicMaterial({
      color: arcCfg.color,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arcLine = new THREE.Line(arcGeo, arcMat);
    arcLine.rotation.set(arcCfg.tiltX, 0, arcCfg.tiltZ);
    coreGroup.add(arcLine);
    coreArcLines.push({
      line: arcLine,
      positions,
      mat: arcMat,
      baseRadius: arcCfg.baseRadius,
      phaseOffset: arcCfg.phaseOffset,
      tiltX: arcCfg.tiltX,
      tiltZ: arcCfg.tiltZ,
    });
  }

  // Multi-spectrum Holographic upward projection cone linking AETHER Core to AERIS
  const beamGeo = new THREE.CylinderGeometry(0.88, 0.34, 2.28, 40, 1, true);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x38bdf8) },
      uSecondaryColor: { value: new THREE.Color(0xa855f7) },
      uIntensity: { value: 0.38 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uSecondaryColor;
      uniform float uIntensity;
      void main() {
        float fade = pow(1.0 - vUv.y, 1.75) * smoothstep(0.0, 0.14, vUv.y);
        float streak = 0.72 + 0.28 * sin(vUv.x * 37.699 - uTime * 2.2 + vUv.y * 8.0);
        float mixBand = 0.5 + 0.5 * sin(vUv.x * 12.566 + uTime * 1.4 - vUv.y * 4.0);
        vec3 beamCol = mix(uColor, uSecondaryColor, mixBand * 0.45);
        float alpha = fade * streak * uIntensity;
        gl_FragColor = vec4(beamCol, alpha);
      }
    `,
  });
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.y = 1.08;
  coreGroup.add(beamMesh);

  // Outer soft volumetric blue-white scatter cone (single draw call)
  const scatterBeamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xbae6fd) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec3 uColor;
      void main() {
        float fade = pow(1.0 - vUv.y, 2.2) * smoothstep(0.0, 0.2, vUv.y);
        gl_FragColor = vec4(uColor, fade * 0.14);
      }
    `,
  });
  const scatterBeamMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.16, 0.44, 2.38, 28, 1, true),
    scatterBeamMat
  );
  scatterBeamMesh.position.y = 1.12;
  coreGroup.add(scatterBeamMesh);

  // Machined dark-titanium emitter pedestal ring + 8 radial emitter fins
  const pedestalMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
    anisotropy: 0.65,
    emissive: 0x082f49,
    emissiveIntensity: 0.26,
    envMapIntensity: 1.4,
  });
  const pedestalRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.032, 12, 48),
    pedestalMat
  );
  pedestalRing.rotation.x = Math.PI / 2;
  pedestalRing.position.y = -0.02;
  coreGroup.add(pedestalRing);

  const pedestalCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.56, 0.075, 24),
    pedestalMat
  );
  pedestalCollar.position.y = -0.06;
  coreGroup.add(pedestalCollar);

  const finGeo = new THREE.BoxGeometry(0.045, 0.065, 0.16);
  const finLensMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const finLensGeo = new THREE.SphereGeometry(0.016, 8, 8);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const finGroup = new THREE.Group();
    finGroup.rotation.y = ang;
    const fin = new THREE.Mesh(finGeo, pedestalMat);
    fin.position.set(0, -0.025, 0.49);
    fin.rotation.x = -0.22;
    finGroup.add(fin);
    const lens = new THREE.Mesh(finLensGeo, finLensMat);
    lens.position.set(0, 0.004, 0.44);
    finGroup.add(lens);
    coreGroup.add(finGroup);
  }

  // 4 upward blue-white plasma lightning micro-arcs connecting emitter to hologram aura
  const upwardSegs = 12;
  const upwardBolts: ProceduralRig["upwardBolts"] = [];
  for (let i = 0; i < 4; i++) {
    const posArr = new Float32Array((upwardSegs + 1) * 3);
    const uGeo = new THREE.BufferGeometry();
    uGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    const uMat = new THREE.LineBasicMaterial({
      color: i % 2 === 0 ? 0xf0f9ff : 0x7dd3fc,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const uLine = new THREE.Line(uGeo, uMat);
    coreGroup.add(uLine);
    upwardBolts.push({
      line: uLine,
      positions: posArr,
      mat: uMat,
      angle: (i / 4) * Math.PI * 2 + 0.4,
      phase: i * 1.73,
    });
  }

  root.add(coreGroup);

  // 2. AERIS Humanoid Hologram Body Group
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, -0.04, 0);

  const ivoryPetticoatMat = new THREE.MeshStandardMaterial({
    color: 0xebf3ff,
    roughness: 0.28,
    metalness: 0.16,
    emissive: 0x1e3a8a,
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide,
  });
  applyHologramShaderEffect(ivoryPetticoatMat, hologramUniforms, 0xbae6fd, 0.56);

  const goldHaloMat = new THREE.MeshStandardMaterial({
    color: 0xfcd34d,
    roughness: 0.2,
    metalness: 0.85,
    emissive: 0xd97706,
    emissiveIntensity: 0.42,
  });

  // Legs, thigh garters & sculpted winged gothic boots
  for (const side of [-1, 1]) {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.115, -0.44, side === 1 ? 0.04 : -0.03);
    legGroup.rotation.z = side * -0.035;

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.068, 0.3, 8, 16),
      skinMat
    );
    thigh.position.y = 0.02;
    legGroup.add(thigh);

    // Dark thigh garter ring + sapphire charm
    const garter = new THREE.Mesh(
      new THREE.TorusGeometry(0.071, 0.008, 8, 24),
      dressDarkMat
    );
    garter.rotation.x = Math.PI / 2;
    garter.position.y = 0.03;
    legGroup.add(garter);

    const garterGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.018, 0),
      sapphireMat
    );
    garterGem.position.set(0, 0.022, 0.074);
    legGroup.add(garterGem);

    const boot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.046, 0.43, 16),
      dressDarkMat
    );
    boot.position.y = -0.34;
    legGroup.add(boot);

    const bootCuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.066, 0.008, 8, 24),
      dressTrimMat
    );
    bootCuff.rotation.x = Math.PI / 2;
    bootCuff.position.y = -0.14;
    legGroup.add(bootCuff);

    const bootGem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.026, 0),
      sapphireMat
    );
    bootGem.position.set(0, -0.22, 0.064);
    legGroup.add(bootGem);

    // Signature ankle winglets
    const ankleWing = createScaledFeatherMesh(sharedFeatherGeo, 0.15, 0.055, featherMat);
    ankleWing.position.set(side * 0.064, -0.36, -0.01);
    ankleWing.rotation.z = side * -1.05;
    ankleWing.rotation.y = side * 0.35;
    legGroup.add(ankleWing);

    bodyGroup.add(legGroup);
  }

  // Torso & Futuristic Gothic Corset + Asymmetric Layered Dress
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.175, 0.15, 20),
    dressDarkMat
  );
  pelvis.position.y = -0.2;
  bodyGroup.add(pelvis);

  // Ivory-white pleated inner petticoat
  const laceUnderSkirt = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 0.46, 28, 1, true),
    ivoryPetticoatMat
  );
  laceUnderSkirt.position.set(0, -0.37, -0.01);
  bodyGroup.add(laceUnderSkirt);

  // Short ruffled gothic overskirt
  const outerSkirt = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 0.34, 28, 1, true),
    dressDarkMat
  );
  outerSkirt.position.set(0, -0.31, -0.01);
  bodyGroup.add(outerSkirt);

  // Long sweeping gothic back train (matching open front silhouette)
  const backTrain = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.56, 0.84, 20, 1, true, Math.PI * 0.62, Math.PI * 0.76),
    dressDarkMat
  );
  backTrain.position.set(0, -0.52, -0.05);
  bodyGroup.add(backTrain);

  const trainTrim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.245, 0.57, 0.04, 20, 1, true, Math.PI * 0.62, Math.PI * 0.76),
    dressTrimMat
  );
  trainTrim.position.set(0, -0.92, -0.05);
  bodyGroup.add(trainTrim);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.142, 0.112, 0.36, 20),
    dressDarkMat
  );
  torso.position.y = 0.06;
  bodyGroup.add(torso);

  // Silver filigree corset trim V-ribbons
  for (const side of [-1, 1]) {
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.24, 0.015),
      dressTrimMat
    );
    ribbon.position.set(side * 0.045, 0.04, 0.125);
    ribbon.rotation.z = side * 0.26;
    bodyGroup.add(ribbon);
  }

  const chestGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.046, 0),
    sapphireMat
  );
  chestGem.scale.set(0.85, 1.38, 0.65);
  chestGem.position.set(0, 0.14, 0.145);
  bodyGroup.add(chestGem);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.054, 0.12, 14),
    skinMat
  );
  neck.position.y = 0.28;
  bodyGroup.add(neck);

  // Gothic choker & sapphire pendant
  const choker = new THREE.Mesh(
    new THREE.TorusGeometry(0.054, 0.008, 8, 24),
    dressDarkMat
  );
  choker.rotation.x = Math.PI / 2;
  choker.position.y = 0.265;
  bodyGroup.add(choker);

  const chokerGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.016, 0),
    sapphireMat
  );
  chokerGem.position.set(0, 0.258, 0.058);
  bodyGroup.add(chokerGem);

  // 3. Head, Anime Eyes + Catchlights, Mouth & Split Dual-Tone Hair + Tiara + Gold/Cyan Halo
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.45, 0);

  const cranium = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 24, 24),
    skinMat
  );
  cranium.scale.set(0.95, 1.06, 0.94);
  headGroup.add(cranium);

  // Multi-layered expressive anime eyes (iris + white specular dot + upper lash)
  const lashMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const buildEye = (xOffset: number): THREE.Mesh => {
    const iris = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 14, 14),
      eyeMat
    );
    iris.scale.set(1.15, 1.25, 0.55);
    iris.position.set(xOffset, 0.008, 0.134);

    const glint = new THREE.Mesh(
      new THREE.SphereGeometry(0.0075, 8, 8),
      glintMat
    );
    glint.position.set(-0.007, 0.008, 0.022);
    iris.add(glint);

    const lash = new THREE.Mesh(
      new THREE.TorusGeometry(0.024, 0.0038, 6, 16, Math.PI),
      lashMat
    );
    lash.position.set(0, 0.003, 0.013);
    iris.add(lash);

    headGroup.add(iris);
    return iris;
  };
  const leftEye = buildEye(-0.055);
  const rightEye = buildEye(0.055);

  // Expressive holographic brow arcs
  const browMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.9 });
  const leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.032, 4, 8), browMat);
  leftBrow.rotation.z = Math.PI / 2 + 0.08;
  leftBrow.position.set(-0.055, 0.048, 0.136);
  headGroup.add(leftBrow);

  const rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.004, 0.032, 4, 8), browMat);
  rightBrow.rotation.z = Math.PI / 2 - 0.08;
  rightBrow.position.set(0.055, 0.048, 0.136);
  headGroup.add(rightBrow);

  const mouthMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.0075, 0.03, 6, 10),
    mouthMat
  );
  mouthMesh.rotation.z = Math.PI / 2;
  mouthMesh.position.set(0, -0.068, 0.14);
  headGroup.add(mouthMesh);

  // Sapphire drop earrings
  for (const side of [-1, 1]) {
    const earring = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.017, 0),
      sapphireMat
    );
    earring.scale.set(0.65, 1.45, 0.65);
    earring.position.set(side * 0.155, -0.035, 0.02);
    headGroup.add(earring);
  }

  // Split Silver-White (left) & Midnight-Black (right) Hair Crown, Parted Bangs & Cheek Side-Locks
  const hairCapLeft = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 20, 20, Math.PI * 0.5, Math.PI),
    silverHairMat
  );
  hairCapLeft.position.set(-0.005, 0.022, -0.005);
  headGroup.add(hairCapLeft);

  const hairCapRight = new THREE.Mesh(
    new THREE.SphereGeometry(0.168, 20, 20, -Math.PI * 0.5, Math.PI),
    obsidianHairMat
  );
  hairCapRight.position.set(0.005, 0.022, -0.005);
  headGroup.add(hairCapRight);

  // Front parted bangs & long face-framing side-locks
  for (const side of [-1, 1]) {
    const hairMat = side === -1 ? silverHairMat : obsidianHairMat;
    const bang = new THREE.Mesh(
      new THREE.ConeGeometry(0.038, 0.17, 10),
      hairMat
    );
    bang.rotation.z = side * -0.38;
    bang.rotation.x = Math.PI + 0.15;
    bang.position.set(side * 0.065, 0.085, 0.135);
    headGroup.add(bang);

    const sideLock = new THREE.Mesh(
      new THREE.ConeGeometry(0.036, 0.44, 10),
      hairMat
    );
    sideLock.rotation.x = Math.PI - 0.06;
    sideLock.rotation.z = side * 0.09;
    sideLock.position.set(side * 0.145, -0.06, 0.075);
    headGroup.add(sideLock);
  }

  const hairBackGroup = new THREE.Group();
  hairBackGroup.position.set(0, 0.04, -0.1);
  const backHairStrands: THREE.Mesh[] = [];
  const backHairBaseRotX: number[] = [];
  for (let i = -3; i <= 3; i++) {
    const isLeftSide = i <= 0;
    const strand = new THREE.Mesh(
      new THREE.ConeGeometry(0.046, 0.8 - Math.abs(i) * 0.055, 10),
      isLeftSide ? silverHairMat : obsidianHairMat
    );
    const baseRotX = Math.PI + 0.14;
    strand.rotation.z = i * 0.09;
    strand.rotation.x = baseRotX;
    strand.position.set(i * 0.056, -0.31, -0.045);
    hairBackGroup.add(strand);
    backHairStrands.push(strand);
    backHairBaseRotX.push(baseRotX);
  }
  headGroup.add(hairBackGroup);

  // Sapphire Crown Tiara
  for (let i = -2; i <= 2; i++) {
    const spike = new THREE.Mesh(
      new THREE.OctahedronGeometry(i === 0 ? 0.034 : 0.022, 0),
      sapphireMat
    );
    spike.scale.set(0.7, 1.5, 0.6);
    const angle = i * 0.36;
    spike.position.set(Math.sin(angle) * 0.158, 0.145, Math.cos(angle) * 0.138);
    headGroup.add(spike);
  }

  // Floating Concentric Gold & Cyan Angelic Halo + 4-Point Sapphire Star
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 0.34, -0.02);
  haloGroup.rotation.x = 0.22;
  const haloOuter = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.011, 12, 64),
    goldHaloMat
  );
  haloOuter.rotation.x = Math.PI / 2;
  haloGroup.add(haloOuter);
  const haloInner = new THREE.Mesh(
    new THREE.TorusGeometry(0.215, 0.007, 12, 48),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  haloInner.rotation.x = Math.PI / 2;
  haloGroup.add(haloInner);

  const haloStar = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.046, 0),
    sapphireMat
  );
  haloStar.scale.set(0.75, 1.35, 0.6);
  haloStar.position.set(0, 0, 0.28);
  haloGroup.add(haloStar);

  for (let s = 1; s <= 3; s++) {
    const a = (s / 4) * Math.PI * 2;
    const node = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.022, 0),
      goldHaloMat
    );
    node.position.set(Math.sin(a) * 0.28, 0, Math.cos(a) * 0.28);
    haloGroup.add(node);
  }
  headGroup.add(haloGroup);

  bodyGroup.add(headGroup);

  // 4. Articulated Arms with Off-Shoulder Flared Lace Sleeves & Wrist Cuffs
  const buildArm = (side: -1 | 1): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.19, 0.2, 0);
    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.036, 0.21, 8, 12),
      skinMat
    );
    upper.position.y = -0.13;
    armPivot.add(upper);

    // Off-shoulder gothic sleeve + ivory lace trim
    const sleeve = new THREE.Mesh(
      new THREE.ConeGeometry(0.088, 0.18, 14, 1, true),
      dressDarkMat
    );
    sleeve.position.y = -0.09;
    armPivot.add(sleeve);

    const sleeveTrim = new THREE.Mesh(
      new THREE.TorusGeometry(0.086, 0.008, 8, 24),
      dressTrimMat
    );
    sleeveTrim.rotation.x = Math.PI / 2;
    sleeveTrim.position.y = -0.18;
    armPivot.add(sleeveTrim);

    const forePivot = new THREE.Group();
    forePivot.position.set(0, -0.25, 0);
    forePivot.rotation.x = side === 1 ? -0.95 : -0.35;
    forePivot.rotation.z = side === 1 ? 0.28 : -0.12;

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.031, 0.19, 8, 12),
      skinMat
    );
    forearm.position.y = -0.11;
    forePivot.add(forearm);

    const wristCuff = new THREE.Mesh(
      new THREE.TorusGeometry(0.036, 0.006, 8, 18),
      dressDarkMat
    );
    wristCuff.rotation.x = Math.PI / 2;
    wristCuff.position.y = -0.19;
    forePivot.add(wristCuff);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.033, 10, 10),
      skinMat
    );
    hand.scale.set(0.85, 1.3, 0.65);
    hand.position.y = -0.23;
    forePivot.add(hand);

    armPivot.add(forePivot);
    armPivot.rotation.z = side * 0.22;
    return armPivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  bodyGroup.add(leftArm);
  bodyGroup.add(rightArm);

  // 5. Twin Multi-Feathered Angelic Wings with Gothic Shoulder Brackets & Dangling Diamond Chains
  const leftWingAuraMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rightWingAuraMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const buildWing = (
    side: -1 | 1,
    auraMat: THREE.MeshBasicMaterial,
    featherOut: THREE.Mesh[],
    baseRotZOut: number[]
  ): THREE.Group => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.1, 0.18, -0.13);
    wing.rotation.y = side * -0.26;

    // Dark gothic filigree wing mount bracket
    const bracket = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.045, 0.03),
      dressDarkMat
    );
    bracket.position.set(side * 0.14, 0.15, -0.01);
    bracket.rotation.z = side * 0.42;
    wing.add(bracket);

    const primaryCount = 9;
    for (let i = 0; i < primaryCount; i++) {
      const t = i / (primaryCount - 1);
      const len = 0.74 + Math.sin(t * Math.PI * 0.85) * 0.56;
      const feather = createScaledFeatherMesh(sharedFeatherGeo, len, 0.13, featherMat);
      feather.position.set(side * (0.08 + t * 0.34), 0.12 - t * 0.24, -t * 0.04);
      const rotZ = side * (-0.52 - t * 1.15);
      feather.rotation.z = rotZ;
      feather.rotation.y = side * 0.18;
      wing.add(feather);
      featherOut.push(feather);
      baseRotZOut.push(rotZ);
    }

    const secondaryCount = 7;
    for (let j = 0; j < secondaryCount; j++) {
      const t = j / (secondaryCount - 1);
      const len = 0.44 + (1 - t) * 0.22;
      const feather = createScaledFeatherMesh(sharedFeatherGeo, len, 0.1, dressTrimMat);
      feather.position.set(side * (0.06 + t * 0.22), 0.02 - t * 0.2, 0.03);
      const rotZ = side * (-0.75 - t * 1.1);
      feather.rotation.z = rotZ;
      wing.add(feather);
      featherOut.push(feather);
      baseRotZOut.push(rotZ);
    }

    // Translucent holographic energy wing aura arc
    const auraBlade = createScaledFeatherMesh(sharedFeatherGeo, 1.32, 0.42, auraMat);
    auraBlade.position.set(side * 0.28, 0.04, -0.06);
    auraBlade.rotation.z = side * -1.1;
    wing.add(auraBlade);

    // Vertical dangling chains of faceted sapphire diamonds along each wing
    for (let k = 0; k < 3; k++) {
      const baseX = side * (0.38 + k * 0.24);
      const baseY = 0.18 - k * 0.16;
      const chainLine = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0025, 0.0025, 0.24, 6),
        dressTrimMat
      );
      chainLine.position.set(baseX, baseY - 0.12, 0.02);
      wing.add(chainLine);

      for (let d = 0; d < 2; d++) {
        const gem = new THREE.Mesh(
          new THREE.OctahedronGeometry(d === 1 ? 0.03 : 0.02, 0),
          sapphireMat
        );
        gem.scale.set(0.65, 1.45, 0.65);
        gem.position.set(baseX, baseY - 0.1 - d * 0.12, 0.025);
        wing.add(gem);
      }
    }

    return wing;
  };

  const leftWingFeathers: THREE.Mesh[] = [];
  const rightWingFeathers: THREE.Mesh[] = [];
  const leftWingFeatherBaseRotZ: number[] = [];
  const rightWingFeatherBaseRotZ: number[] = [];
  const leftWing = buildWing(-1, leftWingAuraMat, leftWingFeathers, leftWingFeatherBaseRotZ);
  const rightWing = buildWing(1, rightWingAuraMat, rightWingFeathers, rightWingFeatherBaseRotZ);
  bodyGroup.add(leftWing);
  bodyGroup.add(rightWing);

  root.add(bodyGroup);

  // 6. Orbiting Multi-Spectrum Iridescent Crystal Shards around AERIS
  const crystalRingGroup = new THREE.Group();
  const crystalShardMats: THREE.MeshPhysicalMaterial[] = [];
  const shardColors = [0x38bdf8, 0x818cf8, 0xe879f9, 0x22d3ee];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const radius = 0.92 + (i % 2) * 0.22;
    const shardTint = shardColors[i % shardColors.length];
    const shardMat = new THREE.MeshPhysicalMaterial({
      color: shardTint,
      emissive: shardTint,
      emissiveIntensity: 0.85,
      roughness: 0.08,
      metalness: 0.34,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      iridescence: 1.0,
      iridescenceIOR: 1.65,
      transparent: true,
      opacity: 0.84,
    });
    crystalShardMats.push(shardMat);
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.045 + (i % 3) * 0.015, 0),
      shardMat
    );
    shard.scale.set(0.55, 1.75, 0.55);
    shard.position.set(
      Math.cos(angle) * radius,
      -0.35 + ((i % 4) - 1.5) * 0.38,
      Math.sin(angle) * radius
    );
    shard.rotation.set(i * 0.4, angle, 0.25);
    crystalRingGroup.add(shard);
  }
  root.add(crystalRingGroup);

  // 7. Ascending Multi-Spectrum Soft-Sprite Holographic Prism Motes
  const particleTex = createHoloParticleTexture();
  const particleCount = 120;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const paletteRgb = [
    [0.22, 0.74, 0.98], // Cyan
    [0.51, 0.55, 0.97], // Violet
    [0.91, 0.47, 0.97], // Pink-magenta
    [0.49, 0.83, 0.99], // Ice-blue
  ];
  for (let i = 0; i < particleCount; i++) {
    const a = (i / particleCount) * Math.PI * 10;
    const r = 0.35 + ((i * 37) % 100) / 100 * 1.05;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = -1.05 + ((i * 53) % 100) / 100 * 2.15;
    positions[i * 3 + 2] = Math.sin(a) * r;
    const c = paletteRgb[i % paletteRgb.length];
    colors[i * 3] = c[0];
    colors[i * 3 + 1] = c[1];
    colors[i * 3 + 2] = c[2];
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const pMat = new THREE.PointsMaterial({
    map: particleTex,
    size: 0.048,
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    alphaTest: 0.01,
  });
  const particlePoints = new THREE.Points(pGeo, pMat);
  root.add(particlePoints);

  // 8. Holographic Scan Sweep Ring & Dual-Spectrum Floor Projection Rings
  const scanSweepMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const scanSweepRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.7, 0.0085, 10, 72),
    scanSweepMat
  );
  scanSweepRing.rotation.x = Math.PI / 2;
  scanSweepRing.position.y = -0.95;
  root.add(scanSweepRing);

  const floorProjectionMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const floorProjectionRing = new THREE.Mesh(
    new THREE.RingGeometry(0.44, 1.18, 64),
    floorProjectionMat
  );
  floorProjectionRing.rotation.x = -Math.PI / 2;
  floorProjectionRing.position.y = -1.06;
  root.add(floorProjectionRing);

  const floorOuterMat = new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const floorOuterRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.24, 0.009, 10, 96),
    floorOuterMat
  );
  floorOuterRing.rotation.x = Math.PI / 2;
  floorOuterRing.position.y = -1.05;
  root.add(floorOuterRing);

  // High-res procedural radial holographic calibration reticle (1 draw call, crisp on Android)
  const retCanvas = document.createElement("canvas");
  retCanvas.width = 512;
  retCanvas.height = 512;
  const rctx = retCanvas.getContext("2d");
  if (rctx) {
    const cx = 256;
    const cy = 256;
    rctx.clearRect(0, 0, 512, 512);
    const bg = rctx.createRadialGradient(cx, cy, 24, cx, cy, 250);
    bg.addColorStop(0, "rgba(186,230,253,0.34)");
    bg.addColorStop(0.32, "rgba(56,189,248,0.16)");
    bg.addColorStop(0.75, "rgba(99,102,241,0.06)");
    bg.addColorStop(1, "rgba(0,0,0,0)");
    rctx.fillStyle = bg;
    rctx.beginPath();
    rctx.arc(cx, cy, 250, 0, Math.PI * 2);
    rctx.fill();

    // Concentric precision rings
    const radii = [92, 138, 188, 226, 242];
    radii.forEach((rad, idx) => {
      rctx.strokeStyle = idx % 2 === 0 ? "rgba(125,211,252,0.72)" : "rgba(224,242,254,0.48)";
      rctx.lineWidth = idx === 2 ? 2.5 : 1.3;
      if (idx === 1) rctx.setLineDash([12, 8]);
      else if (idx === 3) rctx.setLineDash([4, 10]);
      else rctx.setLineDash([]);
      rctx.beginPath();
      rctx.arc(cx, cy, rad, 0, Math.PI * 2);
      rctx.stroke();
    });
    rctx.setLineDash([]);

    // Degree tick marks around calibration ring
    for (let d = 0; d < 72; d++) {
      const ang = (d / 72) * Math.PI * 2;
      const major = d % 6 === 0;
      const r0 = major ? 174 : 181;
      const r1 = major ? 196 : 191;
      rctx.strokeStyle = major ? "rgba(240,249,255,0.86)" : "rgba(56,189,248,0.52)";
      rctx.lineWidth = major ? 2 : 1;
      rctx.beginPath();
      rctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      rctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      rctx.stroke();
    }

    // 4 subtle cardinal energy crosshairs
    rctx.strokeStyle = "rgba(186,230,253,0.45)";
    rctx.lineWidth = 1.2;
    for (let c = 0; c < 4; c++) {
      const ang = (c / 4) * Math.PI * 2;
      rctx.beginPath();
      rctx.moveTo(cx + Math.cos(ang) * 96, cy + Math.sin(ang) * 96);
      rctx.lineTo(cx + Math.cos(ang) * 168, cy + Math.sin(ang) * 168);
      rctx.stroke();
    }
  }
  const reticleTex = new THREE.CanvasTexture(retCanvas);
  reticleTex.colorSpace = THREE.SRGBColorSpace;
  reticleTex.anisotropy = 4;
  const reticleMat = new THREE.MeshBasicMaterial({
    map: reticleTex,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const reticleDisc = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 3.15), reticleMat);
  reticleDisc.rotation.x = -Math.PI / 2;
  reticleDisc.position.y = -1.075;
  root.add(reticleDisc);

  return {
    root,
    bodyGroup,
    headGroup,
    leftEye,
    rightEye,
    leftBrow,
    rightBrow,
    eyeMat,
    mouthMesh,
    mouthMat,
    haloGroup,
    leftWing,
    rightWing,
    leftWingFeathers,
    rightWingFeathers,
    leftWingFeatherBaseRotZ,
    rightWingFeatherBaseRotZ,
    leftWingAuraMat,
    rightWingAuraMat,
    leftArm,
    rightArm,
    hairBackGroup,
    backHairStrands,
    backHairBaseRotX,
    crystalRingGroup,
    crystalShardMats,
    hologramUniforms,
    particlePoints,
    particleGeo: pGeo,
    particleMat: pMat,
    particleTex,
    coreGroup,
    coreRings,
    coreRingMats,
    coreInnerOrb,
    coreOrbMat,
    coreShellMesh,
    coreShellMat: shellMat,
    coreArcLines,
    beamMesh,
    beamMat,
    scanSweepRing,
    scanSweepMat,
    floorProjectionRing,
    floorProjectionMat,
    floorOuterRing,
    floorOuterMat,
    reticleDisc,
    reticleTex,
    upwardBolts,
  };
}

function disposeMaterialAndMaps(mat: THREE.Material): void {
  const stdMat = mat as THREE.MeshStandardMaterial;
  if (stdMat.map) stdMat.map.dispose();
  const shaderMat = mat as THREE.ShaderMaterial;
  if (shaderMat.uniforms?.uMap?.value instanceof THREE.Texture) {
    shaderMat.uniforms.uMap.value.dispose();
  }
  mat.dispose();
}

function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i++) {
        disposeMaterialAndMaps(mat[i]);
      }
    } else if (mat) {
      disposeMaterialAndMaps(mat);
    }
  });
}

function fitObjectIntoBounds(
  obj: THREE.Object3D,
  maxHeight: number,
  maxHorizSpan: number,
  groundY: number | null
): void {
  obj.position.set(0, 0, 0);
  obj.scale.setScalar(1);
  obj.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scaleY = size.y > 0.001 ? maxHeight / size.y : 1;
  const horiz = Math.max(size.x, size.z, 0.001);
  const scaleH = maxHorizSpan / horiz;
  const uniformScale = Math.min(scaleY, scaleH);
  obj.scale.setScalar(uniformScale);
  obj.updateMatrixWorld(true);

  box.setFromObject(obj);
  box.getCenter(center);
  obj.position.x -= center.x;
  obj.position.z -= center.z;
  if (groundY === null) {
    obj.position.y -= center.y;
  } else {
    obj.position.y += groundY - box.min.y;
  }
  obj.updateMatrixWorld(true);
}

function getHologramCameraPose(
  preset: HologramCameraPreset,
  aspect: number
): { pos: [number, number, number]; target: [number, number, number] } {
  const portraitScale = aspect < 1 ? Math.min(1.42, 1 + (1 - aspect) * 0.68) : 1;
  switch (preset) {
    case "closeup":
      return {
        pos: [0.18, 0.42, 2.25 * portraitScale],
        target: [0, 0.34, 0],
      };
    case "three_quarter":
      return {
        pos: [1.85 * portraitScale, 0.48, 3.35 * portraitScale],
        target: [0, -0.06, 0],
      };
    case "fullbody":
      return {
        pos: [0, 0.08, 4.45 * portraitScale],
        target: [0, -0.14, 0],
      };
    case "front":
    default:
      return {
        pos: [0, 0.14, 3.65 * portraitScale],
        target: [0, -0.08, 0],
      };
  }
}

export const AerisHologram3D: React.FC<AerisHologram3DProps> = ({
  activity,
  expression,
  speechAmplitude,
  aerisState,
  autoOrbit,
  cameraPreset = "front",
  resetSignal = 0,
  customModel,
  customCoreVisual = null,
  attachedHologram = null,
  animationSettings = DEFAULT_ANIMATION_SETTINGS,
  hologramLayer,
  onModelStatusChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const reloadCompanionRef = useRef<((spec: AerisHologramAttachment | null) => void) | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [modelTypeAttr, setModelTypeAttr] = useState<string>("procedural");

  const resolvedExpression =
    expression ?? mapActivityAndTextToExpression(activity);
  const isMobileViewport =
    typeof window !== "undefined" ? window.innerWidth < 640 : false;
  const resolvedQualityTier = resolveAnimationBudget(
    animationSettings,
    isMobileViewport,
    false
  ).tier;

  // Stable key that triggers geometry reload ONLY when model identity/source changes
  // (sliders like scale/offset/opacity/rotation update live with zero rebuild!)
  const attachedAssetKey = attachedHologram && attachedHologram.enabled
    ? [
        attachedHologram.id,
        attachedHologram.archetype,
        attachedHologram.sourceType,
        attachedHologram.sourceImageUrl ?? "",
        attachedHologram.normalMapUrl ?? "",
        attachedHologram.modelFileUrl ?? "",
        attachedHologram.materialPreset,
        attachedHologram.colorHex,
        attachedHologram.holoTint,
      ].join("|")
    : "none";

  const livePropsRef = useRef({
    activity,
    expression: resolvedExpression,
    speechAmplitude,
    aerisState,
    autoOrbit,
    cameraPreset,
    resetSignal,
    animationSettings,
    hologramLayer,
    attachedHologram,
  });
  livePropsRef.current = {
    activity,
    expression: resolvedExpression,
    speechAmplitude,
    aerisState,
    autoOrbit,
    cameraPreset,
    resetSignal,
    animationSettings,
    hologramLayer,
    attachedHologram,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let isPageHidden =
      typeof document !== "undefined" ? document.visibilityState === "hidden" : false;
    let isOffscreen = false;

    // Renderer initialization with WebGL & software GL check
    let renderer: THREE.WebGLRenderer;
    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement("canvas");
      const probeGl =
        probeCanvas.getContext("webgl2") || probeCanvas.getContext("webgl");
      isSoftwareGl = detectSoftwareWebGL(probeGl);
      const initBudget = resolveAnimationBudget(
        livePropsRef.current.animationSettings,
        window.innerWidth < 640,
        isSoftwareGl
      );

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && initBudget.tier !== "low",
        alpha: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(
        isSoftwareGl
          ? 1
          : Math.min(window.devicePixelRatio || 1, initBudget.pixelRatioCap)
      );
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
    } catch {
      onModelStatusChange?.({
        loadedType: "procedural",
        modelName: "AERIS Hologram",
        error: "WebGL renderer unavailable on this device.",
      });
      return;
    }

    const canvas = renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    container.innerHTML = "";
    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    canvas.addEventListener("webglcontextrestored", onContextRestored);

    const scene = new THREE.Scene();

    // Environment & Three-point studio + core projector lighting
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width = Math.max(280, container.clientWidth);
    const height = Math.max(260, container.clientHeight);
    const initAspect = width / height;
    const initPose = getHologramCameraPose(livePropsRef.current.cameraPreset, initAspect);
    const camera = new THREE.PerspectiveCamera(40, initAspect, 0.1, 45);
    camera.position.set(...initPose.pos);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0a0f2c, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.5);
    keyLight.position.set(2.4, 3.2, 3.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 1.05);
    fillLight.position.set(-3.0, 1.2, 2.4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.95);
    rimLight.position.set(0.2, 2.5, -3.5);
    scene.add(rimLight);

    const projectorLight = new THREE.PointLight(0x38bdf8, 3.2, 7.0);
    projectorLight.position.set(0, -1.05, 0);
    scene.add(projectorLight);

    // Build integrated AETHER Core + Procedural AERIS Hologram + AETHER Sentinel Core Hologram
    const proceduralRig = buildProceduralAerisScene();
    scene.add(proceduralRig.root);

    // Custom Core mount group inside coreGroup
    const customCoreGroup = new THREE.Group();
    proceduralRig.coreGroup.add(customCoreGroup);

    const loadCustomCoreIntoScene = async (coreData: StoredCoreVisual | null) => {
      while (customCoreGroup.children.length > 0) {
        const child = customCoreGroup.children[0];
        customCoreGroup.remove(child);
        disposeObjectTree(child);
      }
      proceduralRig.coreInnerOrb.visible = false;
      proceduralRig.coreShellMesh.visible = true;

      if (!coreData) return;

      try {
        if (coreData.format === "image" && coreData.dataUrl) {
          const tex = await new THREE.TextureLoader().loadAsync(coreData.dataUrl);
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          const img = tex.image as { width?: number; height?: number } | undefined;
          const aspect =
            img && img.width && img.height ? img.width / img.height : 1;

          const discMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: {
              uMap: { value: tex },
              uAspect: { value: aspect },
            },
            vertexShader: `
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform sampler2D uMap;
              uniform float uAspect;
              varying vec2 vUv;
              void main() {
                vec2 centered = vUv - 0.5;
                float dist = length(centered) * 2.0;
                float mask = 1.0 - smoothstep(0.72, 1.0, dist);
                vec2 texUv = centered;
                if (uAspect > 1.0) texUv.x /= uAspect;
                else texUv.y *= uAspect;
                vec4 col = texture2D(uMap, texUv + 0.5);
                float rim = smoothstep(0.65, 0.92, dist) * (1.0 - smoothstep(0.92, 1.0, dist));
                vec3 finalCol = col.rgb + vec3(0.22, 0.74, 0.98) * rim * 0.75;
                gl_FragColor = vec4(finalCol, col.a * mask);
              }
            `,
          });

          const discPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), discMat);
          discPlane.rotation.x = -0.18;
          customCoreGroup.add(discPlane);
          proceduralRig.coreInnerOrb.visible = false;
        } else if (coreData.format === "glb" && coreData.buffer) {
          const loader = new GLTFLoader();
          const gltf = await loader.parseAsync(coreData.buffer.slice(0), "");
          if (disposed) return;
          const coreRoot = gltf.scene;
          fitObjectIntoBounds(coreRoot, 0.74, 0.74, null);
          customCoreGroup.add(coreRoot);
          proceduralRig.coreInnerOrb.visible = false;
          proceduralRig.coreShellMesh.visible = false;
        }
      } catch {
        proceduralRig.coreInnerOrb.visible = false;
        proceduralRig.coreShellMesh.visible = true;
      }
    };

    void loadCustomCoreIntoScene(customCoreVisual);

    // Optional uploaded .vrm / .glb / image hologram mount group (auto-fitted cleanly above Core)
    const externalGroup = new THREE.Group();
    proceduralRig.root.add(externalGroup);
    let activeVrm: VRM | null = null;
    let activeMixer: THREE.AnimationMixer | null = null;
    let activeHoloImageMat: THREE.ShaderMaterial | null = null;
    let loadedKind: "procedural" | "vrm" | "glb" | "image" = "procedural";

    const loadExternalModel = async (modelData: StoredAerisModel | null) => {
      if (activeMixer) {
        activeMixer.stopAllAction();
        activeMixer = null;
      }
      if (activeVrm) {
        VRMUtils.deepDispose(activeVrm.scene);
        activeVrm = null;
      }
      while (externalGroup.children.length > 0) {
        const child = externalGroup.children[0];
        externalGroup.remove(child);
        disposeObjectTree(child);
      }

      if (!modelData) {
        proceduralRig.bodyGroup.visible = true;
        loadedKind = "procedural";
        setModelTypeAttr("procedural");
        onModelStatusChange?.({
          loadedType: "procedural",
          modelName: "AERIS",
        });
        return;
      }

      try {
        if (modelData.format === "image" && modelData.dataUrl) {
          // Project image as a real 3D translucent holographic plane inside the WebGL scene
          const tex = await new THREE.TextureLoader().loadAsync(modelData.dataUrl);
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          const img = tex.image as { width?: number; height?: number } | undefined;
          const aspect =
            img && img.width && img.height ? Math.max(0.45, Math.min(1.6, img.width / img.height)) : 0.78;
          const planeH = 1.68;
          const planeW = planeH * aspect;

          const holoImageMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: {
              uMap: { value: tex },
              uTime: { value: 0 },
              uAmp: { value: 0 },
            },
            vertexShader: `
              varying vec2 vUv;
              void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform sampler2D uMap;
              uniform float uTime;
              uniform float uAmp;
              varying vec2 vUv;
              void main() {
                vec4 texel = texture2D(uMap, vUv);
                float edgeX = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
                float edgeY = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.92, 1.0, vUv.y));
                float scan = 0.9 + 0.1 * sin(vUv.y * 95.0 - uTime * 5.0);
                vec3 holoGlow = mix(texel.rgb, vec3(0.35, 0.78, 1.0), 0.14 + uAmp * 0.2);
                gl_FragColor = vec4(holoGlow * scan, texel.a * edgeX * edgeY * 0.94);
              }
            `,
          });

          const holoGroup = new THREE.Group();
          const planeMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(planeW, planeH),
            holoImageMat
          );
          holoGroup.add(planeMesh);

          const frameRing = new THREE.Mesh(
            new THREE.TorusGeometry(Math.max(planeW, planeH) * 0.52, 0.009, 10, 72),
            new THREE.MeshBasicMaterial({
              color: 0x38bdf8,
              transparent: true,
              opacity: 0.42,
            })
          );
          holoGroup.add(frameRing);

          fitObjectIntoBounds(holoGroup, 1.78, 1.5, -0.88);
          externalGroup.add(holoGroup);
          activeHoloImageMat = holoImageMat;
          proceduralRig.bodyGroup.visible = false;
          loadedKind = "image";
          setModelTypeAttr("image");
          onModelStatusChange?.({
            loadedType: "image",
            modelName: modelData.name,
          });
          return;
        }

        if (!modelData.buffer) {
          throw new Error("Empty model payload.");
        }

        const loader = new GLTFLoader();
        loader.register((parser) => new VRMLoaderPlugin(parser));
        const gltf = await loader.parseAsync(modelData.buffer.slice(0), "");
        if (disposed) return;

        const vrm = gltf.userData.vrm as VRM | undefined;
        const modelRoot = vrm ? vrm.scene : gltf.scene;
        if (vrm) {
          VRMUtils.rotateVRM0(vrm);
        }

        // Auto-fit proportionally within X, Y, Z hologram boundaries above Core projector
        fitObjectIntoBounds(modelRoot, 1.84, 1.52, -0.9);

        const modelEmissiveTint = new THREE.Color(0x0c4a6e);
        modelRoot.traverse((node) => {
          const m = node as THREE.Mesh;
          if (m.isMesh && m.material) {
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of mats) {
              if ("emissive" in mat && mat instanceof THREE.MeshStandardMaterial) {
                mat.emissive.lerp(modelEmissiveTint, 0.16);
                mat.emissiveIntensity = Math.max(mat.emissiveIntensity ?? 0, 0.2);
              }
            }
          }
        });

        externalGroup.add(modelRoot);
        proceduralRig.bodyGroup.visible = false;

        if (vrm) {
          activeVrm = vrm;
          loadedKind = "vrm";
          setModelTypeAttr("vrm");
          onModelStatusChange?.({
            loadedType: "vrm",
            modelName: modelData.name,
          });
        } else {
          if (gltf.animations && gltf.animations.length > 0) {
            activeMixer = new THREE.AnimationMixer(modelRoot);
            const action = activeMixer.clipAction(gltf.animations[0]);
            action.play();
          }
          loadedKind = "glb";
          setModelTypeAttr("glb");
          onModelStatusChange?.({
            loadedType: "glb",
            modelName: modelData.name,
          });
        }
      } catch (err) {
        proceduralRig.bodyGroup.visible = true;
        loadedKind = "procedural";
        setModelTypeAttr("procedural");
        onModelStatusChange?.({
          loadedType: "procedural",
          modelName: "AERIS",
          error:
            err instanceof Error
              ? `Could not load ${modelData.name}: ${err.message}`
              : `Could not load ${modelData.name}.`,
        });
      }
    };

    void loadExternalModel(customModel);

    // Persistent Companion 3D Hologram Mount (positioned beside AERIS, never covering her)
    const attachedGroup = new THREE.Group();
    attachedGroup.name = "AERIS_CompanionHologramGroup";
    scene.add(attachedGroup);

    const attachedSpinGroup = new THREE.Group();
    attachedSpinGroup.name = "AERIS_CompanionSpinGroup";
    attachedGroup.add(attachedSpinGroup);

    const attachedRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const attachedBaseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.56, 48),
      attachedRingMat
    );
    attachedBaseRing.rotation.x = -Math.PI / 2;
    attachedBaseRing.position.set(0, -0.68, 0);
    attachedBaseRing.visible = false;
    attachedGroup.add(attachedBaseRing);

    const attachedUniformTargets: HoloUniformTarget[] = [];
    const attachedOpacityMaterials: Array<{ mat: THREE.Material; baseOpacity: number }> = [];
    let attachedMixer: THREE.AnimationMixer | null = null;
    let attachedLoadToken = 0;

    const loadAttachedCompanion = async (spec: AerisHologramAttachment | null) => {
      const token = ++attachedLoadToken;
      if (attachedMixer) {
        attachedMixer.stopAllAction();
        attachedMixer = null;
      }
      attachedUniformTargets.length = 0;
      attachedOpacityMaterials.length = 0;
      while (attachedSpinGroup.children.length > 0) {
        const child = attachedSpinGroup.children[0];
        attachedSpinGroup.remove(child);
        disposeObject3D(child);
      }

      if (!spec || !spec.enabled) {
        attachedBaseRing.visible = false;
        return;
      }

      try {
        let modelRoot: THREE.Object3D | null = null;
        let clips: THREE.AnimationClip[] = [];

        if (spec.sourceType === "glb" && spec.modelFileUrl) {
          const gltfLoader = new GLTFLoader();
          const gltf = await gltfLoader.loadAsync(spec.modelFileUrl);
          if (disposed || token !== attachedLoadToken) {
            disposeObject3D(gltf.scene);
            return;
          }
          modelRoot = gltf.scene;
          clips = gltf.animations ?? [];
        } else {
          const built = await buildParametric3DAsset({
            ...DEFAULT_THREE_PARAMS,
            archetype: spec.archetype,
            detailLevel: isSoftwareGl ? "standard" : "high",
            materialPreset: spec.materialPreset,
            colorHex: spec.colorHex,
            sourceImageDataUrl: spec.sourceImageUrl,
            normalMapDataUrl: spec.normalMapUrl,
            pedestal: false,
            haloRing: false,
            emissiveTrim: true,
          });
          if (disposed || token !== attachedLoadToken) {
            disposeObject3D(built.group);
            return;
          }
          modelRoot = built.group;
          clips = built.animations;
        }

        if (!modelRoot) return;

        // Normalize size cleanly to fit companion slot beside AERIS (~1.42 tall)
        modelRoot.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(modelRoot);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        if (!box.isEmpty()) {
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(0.01, size.x, size.y, size.z);
          const fitScale = 1.48 / maxDim;
          modelRoot.scale.multiplyScalar(fitScale);
          modelRoot.position.set(
            -center.x * fitScale,
            -center.y * fitScale,
            -center.z * fitScale
          );
        }

        // Apply AERIS-matched blue-white iridescent holographic shader & transparency
        const tintColor = new THREE.Color(spec.holoTint || "#38bdf8");
        attachedRingMat.color.copy(tintColor);
        modelRoot.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          node.castShadow = false;
          node.receiveShadow = false;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          mats.forEach((m) => {
            if (!m) return;
            const isArtLayer = node.name === "Angel_ArtworkHoloProjection";
            if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) {
              const baseOp = isArtLayer ? 0.68 : m.transparent ? Math.min(0.95, m.opacity) : 0.9;
              m.transparent = true;
              m.opacity = baseOp * (spec.opacity ?? 0.9);
              if (!isArtLayer) {
                applyHologramShaderEffect(
                  m,
                  attachedUniformTargets,
                  tintColor.getHex(),
                  0.68,
                  0xc084fc
                );
              }
              attachedOpacityMaterials.push({ mat: m, baseOpacity: baseOp });
            } else {
              const baseOp = m.transparent ? m.opacity : 0.9;
              attachedOpacityMaterials.push({ mat: m, baseOpacity: baseOp });
            }
          });
        });

        attachedSpinGroup.add(modelRoot);
        attachedBaseRing.visible = true;

        if (clips.length > 0 && !isSoftwareGl) {
          attachedMixer = new THREE.AnimationMixer(modelRoot);
          const action = attachedMixer.clipAction(clips[0]);
          action.play();
        }
      } catch {
        attachedBaseRing.visible = false;
      }
    };

    reloadCompanionRef.current = (spec) => {
      void loadAttachedCompanion(spec);
    };
    void loadAttachedCompanion(livePropsRef.current.attachedHologram);

    // 360° Touch & Mouse OrbitControls
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minDistance = 2.05;
    controls.maxDistance = 7.2;
    controls.minAzimuthAngle = -Infinity;
    controls.maxAzimuthAngle = Infinity;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = 2.08;
    controls.target.set(...initPose.target);
    controls.update();
    controls.saveState();

    let isUserDragging = false;
    let cameraPresetGoalActive = false;
    const cameraGoalPos = new THREE.Vector3(...initPose.pos);
    const cameraGoalTarget = new THREE.Vector3(...initPose.target);
    const onControlStart = () => {
      isUserDragging = true;
      cameraPresetGoalActive = false;
    };
    const onControlEnd = () => {
      isUserDragging = false;
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("end", onControlEnd);

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Non-fatal shader pre-warm fallback
      }
    }

    // ResizeObserver keeps projection crisp & unclipped on mobile portrait viewports
    const handleResize = () => {
      if (disposed || !container) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      const asp = w / h;
      camera.aspect = asp;
      if (!isUserDragging && !cameraPresetGoalActive) {
        const pose = getHologramCameraPose(livePropsRef.current.cameraPreset, asp);
        const dist = camera.position.length();
        const idealDist = Math.hypot(...pose.pos);
        if (Math.abs(dist - idealDist) < 1.35) {
          camera.position.setLength(idealDist);
        }
      }
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    handleResize();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(handleResize)
        : null;
    ro?.observe(container);

    // Pre-allocated animation state & palette targets (zero per-frame allocations)
    const clock = new THREE.Clock();
    const frameHoloParams = getHologramStateParams(
      livePropsRef.current.activity,
      livePropsRef.current.expression,
      0
    );
    let cachedBudgetIsMobile = (container?.clientWidth ?? 640) < 640;
    let cachedBudgetQuality = livePropsRef.current.animationSettings.quality;
    let cachedBudgetAutoAdapt = livePropsRef.current.animationSettings.autoAdaptMobile;
    let cachedFxParticles = livePropsRef.current.animationSettings.effects.particles;
    let cachedFxRings = livePropsRef.current.animationSettings.effects.orbitalRings;
    let cachedFxLightning = livePropsRef.current.animationSettings.effects.lightningWaves;
    let cachedFxWings = livePropsRef.current.animationSettings.effects.energyWings;
    let cachedFxScan = livePropsRef.current.animationSettings.effects.scanSweep;
    let cachedFxExpr = livePropsRef.current.animationSettings.effects.facialExpressions;
    let cachedBudget = resolveAnimationBudget(
      livePropsRef.current.animationSettings,
      cachedBudgetIsMobile,
      isSoftwareGl
    );

    let smoothAmp = 0;
    let blinkTimer = 0;
    let nextBlinkAt = 3.2;
    let doubleBlinkArmed = false;
    let voicePhase = 0;
    let currentRotOffset = 0;
    let currentZoomScale = 1;
    let lastResetSignal = livePropsRef.current.resetSignal;
    let lastCameraPreset: HologramCameraPreset = livePropsRef.current.cameraPreset;
    let lastRenderMs = 0;
    let prevActivity: AetherActivityState = livePropsRef.current.activity;
    let completionPulse = 0;
    let materializeProgress = 0.08;
    let postureWalkWeight = 0;
    let postureSitWeight = 0;
    let postureFlyWeight = 0;
    let gestureWavePhase = 0;
    let prevGestureTrigger: string | null | undefined = null;
    let simElapsed = 0;
    const aeroChoreo: AutoChoreographyFrame = {
      modeIndex: 0,
      ringSpeedFactor: 1,
      pulseDepthFactor: 1,
      hoverAmplitude: 0.025,
      swayOffsetX: 0,
      swayTiltZ: 0,
      scanSpeedFactor: 1,
      glowBreathFactor: 1,
      hueDriftAmount: 0.1,
    };

    // Smooth damped activity weights across all 11 states
    let wListen = 0;
    let wSearch = 0;
    let wThink = 0;
    let wSpeak = 0;
    let wLearn = 0;
    let wWork = 0;
    let wSuccess = 0;
    let wWake = 0;
    let wSleep = 0;
    let wError = 0;
    let wOffline = 0;

    const COLOR_IDLE = new THREE.Color(0x38bdf8);
    const COLOR_LISTEN = new THREE.Color(0x22d3ee);
    const COLOR_SEARCH = new THREE.Color(0x60a5fa);
    const COLOR_THINK = new THREE.Color(0x818cf8);
    const COLOR_SPEAK = new THREE.Color(0x7dd3fc);
    const COLOR_LEARN = new THREE.Color(0xa78bfa);
    const COLOR_WORK = new THREE.Color(0x0ea5e9);
    const COLOR_SUCCESS = new THREE.Color(0x34d399);
    const COLOR_WAKE = new THREE.Color(0xbae6fd);
    const COLOR_SLEEP = new THREE.Color(0x1e3a8a);
    const COLOR_ERROR = new THREE.Color(0xf59e0b);
    const COLOR_OFFLINE = new THREE.Color(0x475569);
    const COLOR_COMPLETE = new THREE.Color(0xbae6fd);
    const COLOR_VIOLET = new THREE.Color(0xa855f7);
    const COLOR_PINK = new THREE.Color(0xec4899);
    const activeCoreColor = new THREE.Color(0x38bdf8);
    const boltWhiteTint = new THREE.Color(0xf0f9ff);
    const secondaryHoloColor = new THREE.Color(0xa855f7);
    const wingGlowColor = new THREE.Color(0x38bdf8);
    const themeCoreTarget = new THREE.Color(0x38bdf8);
    const themeAuraTarget = new THREE.Color(0xbae6fd);
    const themeRingTarget = new THREE.Color(0x60a5fa);
    const themeParticleTarget = new THREE.Color(0xe0f2fe);
    const smoothThemeCore = new THREE.Color(0x38bdf8);
    const smoothThemeAura = new THREE.Color(0xbae6fd);
    const smoothThemeRing = new THREE.Color(0x60a5fa);
    const smoothThemeParticle = new THREE.Color(0xe0f2fe);

    const scheduleNextFrame = () => {
      if (disposed || isPageHidden || isOffscreen || rafId !== 0) return;
      rafId = requestAnimationFrame(animate);
    };

    const resumeLoop = () => {
      if (disposed || isPageHidden || isOffscreen || rafId !== 0) return;
      clock.getDelta();
      rafId = requestAnimationFrame(animate);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      isPageHidden = document.visibilityState === "hidden";
      if (isPageHidden) {
        stopLoop();
      } else {
        resumeLoop();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const visible = entries.some((entry) => entry.isIntersecting);
              isOffscreen = !visible;
              if (isOffscreen) {
                stopLoop();
              } else {
                resumeLoop();
              }
            },
            { threshold: 0.01 }
          )
        : null;
    io?.observe(container);

    function animate() {
      rafId = 0;
      if (disposed || isPageHidden || isOffscreen) return;

      const {
        activity: act,
        expression: activeExpression,
        speechAmplitude: ampRaw,
        aerisState: st,
        autoOrbit: orbitFlag,
        cameraPreset: curPreset,
        resetSignal: curResetSignal,
        animationSettings: animCfg,
        hologramLayer: holoTheme,
      } = livePropsRef.current;

      const isMobileNow = (container?.clientWidth ?? 640) < 640;
      const fxNow = animCfg.effects;
      if (
        isMobileNow !== cachedBudgetIsMobile ||
        animCfg.quality !== cachedBudgetQuality ||
        animCfg.autoAdaptMobile !== cachedBudgetAutoAdapt ||
        fxNow.particles !== cachedFxParticles ||
        fxNow.orbitalRings !== cachedFxRings ||
        fxNow.lightningWaves !== cachedFxLightning ||
        fxNow.energyWings !== cachedFxWings ||
        fxNow.scanSweep !== cachedFxScan ||
        fxNow.facialExpressions !== cachedFxExpr
      ) {
        cachedBudgetIsMobile = isMobileNow;
        cachedBudgetQuality = animCfg.quality;
        cachedBudgetAutoAdapt = animCfg.autoAdaptMobile;
        cachedFxParticles = fxNow.particles;
        cachedFxRings = fxNow.orbitalRings;
        cachedFxLightning = fxNow.lightningWaves;
        cachedFxWings = fxNow.energyWings;
        cachedFxScan = fxNow.scanSweep;
        cachedFxExpr = fxNow.facialExpressions;
        cachedBudget = resolveAnimationBudget(animCfg, isMobileNow, isSoftwareGl);
      }
      const budget = cachedBudget;

      // Frame pacing for Software-WebGL / low-tier devices (~30fps cap)
      if (isSoftwareGl || budget.tier === "low") {
        const now = performance.now();
        if (now - lastRenderMs < 33) {
          scheduleNextFrame();
          return;
        }
        lastRenderMs = now;
      }

      const rawDelta = Math.min(0.05, clock.getDelta());
      const themeSpeedMult = holoTheme?.stopped
        ? 0
        : holoTheme?.paused
        ? 0
        : Math.max(0.25, Math.min(2.5, holoTheme?.animationSpeed ?? 1));
      const glowMult = Math.max(0.3, Math.min(2.0, holoTheme?.glowIntensity ?? 1));
      const particleSpeedMult = Math.max(0.25, Math.min(2.5, holoTheme?.particleSpeed ?? 1));
      const delta = rawDelta * themeSpeedMult;
      simElapsed += delta;
      const elapsed = simElapsed;

      proceduralRig.particlePoints.visible = budget.enableParticles;
      proceduralRig.particleGeo.setDrawRange(
        0,
        Math.min(120, budget.ambientParticleCount)
      );
      for (let i = 0; i < proceduralRig.coreRings.length; i++) {
        proceduralRig.coreRings[i].visible = budget.enableOrbitalRings;
      }
      for (let i = 0; i < proceduralRig.coreArcLines.length; i++) {
        proceduralRig.coreArcLines[i].line.visible = budget.enableLightning;
      }
      proceduralRig.scanSweepRing.visible = budget.enableScanSweep;
      proceduralRig.floorProjectionRing.visible = budget.enableScanSweep;
      proceduralRig.floorOuterRing.visible = budget.enableScanSweep;
      proceduralRig.leftWingAuraMat.opacity = budget.enableWingsGlow ? 0.28 : 0;
      proceduralRig.rightWingAuraMat.opacity = budget.enableWingsGlow ? 0.28 : 0;

      if (curResetSignal !== lastResetSignal) {
        lastResetSignal = curResetSignal;
        const asp = camera.aspect || 1;
        const pose = getHologramCameraPose(curPreset, asp);
        controls.reset();
        camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
        controls.update();
        cameraPresetGoalActive = false;
      } else if (curPreset !== lastCameraPreset) {
        lastCameraPreset = curPreset;
        const asp = camera.aspect || 1;
        const pose = getHologramCameraPose(curPreset, asp);
        cameraGoalPos.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        cameraGoalTarget.set(pose.target[0], pose.target[1], pose.target[2]);
        cameraPresetGoalActive = true;
      }

      if (cameraPresetGoalActive && !isUserDragging) {
        const alpha = Math.min(1, delta * 6.5);
        camera.position.lerp(cameraGoalPos, alpha);
        controls.target.lerp(cameraGoalTarget, alpha);
        if (
          camera.position.distanceTo(cameraGoalPos) < 0.03 &&
          controls.target.distanceTo(cameraGoalTarget) < 0.02
        ) {
          cameraPresetGoalActive = false;
        }
      }

      if (act === "waking" && prevActivity !== "waking") {
        materializeProgress = 0.08;
      }
      materializeProgress = Math.min(1, materializeProgress + delta * 1.45);

      // Trigger subtle settle/completion wave when transitioning back to idle or success
      if (
        (act === "idle" || act === "success") &&
        (prevActivity === "speaking" || prevActivity === "thinking" || prevActivity === "searching" || prevActivity === "working")
      ) {
        completionPulse = 1;
      }
      prevActivity = act;
      if (completionPulse > 0) {
        completionPulse = Math.max(0, completionPulse - delta * 1.4);
      }

      // Damp activity weights cleanly for silky 11-state transitions
      wListen = THREE.MathUtils.damp(wListen, act === "listening" ? 1 : 0, 7, delta);
      wSearch = THREE.MathUtils.damp(wSearch, act === "searching" ? 1 : 0, 7, delta);
      wThink = THREE.MathUtils.damp(wThink, act === "thinking" ? 1 : 0, 7, delta);
      wSpeak = THREE.MathUtils.damp(wSpeak, act === "speaking" ? 1 : 0, 8, delta);
      wLearn = THREE.MathUtils.damp(wLearn, act === "learning" ? 1 : 0, 7, delta);
      wWork = THREE.MathUtils.damp(wWork, act === "working" ? 1 : 0, 7, delta);
      wSuccess = THREE.MathUtils.damp(wSuccess, act === "success" ? 1 : 0, 7, delta);
      wWake = THREE.MathUtils.damp(wWake, act === "waking" ? 1 : 0, 7, delta);
      wSleep = THREE.MathUtils.damp(wSleep, act === "sleeping" ? 1 : 0, 5, delta);
      wError = THREE.MathUtils.damp(wError, act === "error" ? 1 : 0, 7, delta);
      wOffline = THREE.MathUtils.damp(wOffline, act === "offline" ? 1 : 0, 5, delta);

      const targetAmp = act === "speaking" ? Math.max(ampRaw, 0.18) : ampRaw;
      smoothAmp = THREE.MathUtils.damp(smoothAmp, targetAmp, 14, delta);
      voicePhase += delta * (4.5 + smoothAmp * 16 + wThink * 2.5 + wWork * 2.0);

      // Blend target Core luminescence color + secondary iridescent hue
      activeCoreColor.copy(COLOR_IDLE);
      if (wListen > 0.01) activeCoreColor.lerp(COLOR_LISTEN, wListen);
      if (wSearch > 0.01) activeCoreColor.lerp(COLOR_SEARCH, wSearch);
      if (wThink > 0.01) activeCoreColor.lerp(COLOR_THINK, wThink);
      if (wLearn > 0.01) activeCoreColor.lerp(COLOR_LEARN, wLearn);
      if (wWork > 0.01) activeCoreColor.lerp(COLOR_WORK, wWork);
      if (wSpeak > 0.01) activeCoreColor.lerp(COLOR_SPEAK, wSpeak * 0.85);
      if (wSuccess > 0.01) activeCoreColor.lerp(COLOR_SUCCESS, wSuccess);
      if (wWake > 0.01) activeCoreColor.lerp(COLOR_WAKE, wWake);
      if (wSleep > 0.01) activeCoreColor.lerp(COLOR_SLEEP, wSleep * 0.88);
      if (wError > 0.01) activeCoreColor.lerp(COLOR_ERROR, wError);
      if (wOffline > 0.01) activeCoreColor.lerp(COLOR_OFFLINE, wOffline * 0.9);
      if (completionPulse > 0.01) activeCoreColor.lerp(COLOR_COMPLETE, completionPulse * 0.45);

      const holoShift = 0.5 + 0.5 * Math.sin(elapsed * 0.85);
      secondaryHoloColor.copy(COLOR_VIOLET).lerp(COLOR_PINK, holoShift * 0.48);
      if (wError > 0.25) secondaryHoloColor.lerp(COLOR_ERROR, wError * 0.7);
      if (wSuccess > 0.25) secondaryHoloColor.lerp(COLOR_SUCCESS, wSuccess * 0.7);

      // Apply user / chatbot / automatic hologram theme smoothly with zero GC allocations
      if (holoTheme) {
        sampleHologramPalette(
          holoTheme,
          elapsed,
          themeCoreTarget,
          themeAuraTarget,
          themeRingTarget,
          themeParticleTarget
        );
        const lerpAlpha = Math.min(1, Math.max(0.02, rawDelta * 3.8 * (holoTheme.colorTransitionSpeed || 0.8)));
        smoothThemeCore.lerp(themeCoreTarget, lerpAlpha);
        smoothThemeAura.lerp(themeAuraTarget, lerpAlpha);
        smoothThemeRing.lerp(themeRingTarget, lerpAlpha);
        smoothThemeParticle.lerp(themeParticleTarget, lerpAlpha);
        const isDefaultIdle =
          holoTheme.preset === "blue" && !holoTheme.autoCycle && holoTheme.animationStyle !== "rainbow";
        if (!isDefaultIdle) {
          activeCoreColor.copy(smoothThemeCore);
          secondaryHoloColor.copy(smoothThemeAura);
          wingGlowColor.copy(smoothThemeRing);
        } else {
          activeCoreColor.lerp(smoothThemeCore, 0.35);
          secondaryHoloColor.lerp(smoothThemeAura, 0.25);
        }
      }

      const stateParams = getHologramStateParams(act, activeExpression, smoothAmp, frameHoloParams);
      const aeroReducedMotion =
        typeof document !== "undefined" &&
        (document.documentElement.classList.contains("reduced-motion") ||
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      if (!holoTheme?.paused && !holoTheme?.stopped && !aeroReducedMotion) {
        sampleAutoChoreography(
          "aeris",
          elapsed,
          Math.max(0.25, Math.min(2.5, holoTheme?.animationSpeed ?? 1)),
          aeroChoreo
        );
      } else {
        aeroChoreo.ringSpeedFactor = 1;
        aeroChoreo.pulseDepthFactor = 1;
        aeroChoreo.hoverAmplitude = 0.025;
        aeroChoreo.swayOffsetX = 0;
        aeroChoreo.swayTiltZ = 0;
        aeroChoreo.scanSpeedFactor = 1;
        aeroChoreo.glowBreathFactor = 1;
        aeroChoreo.hueDriftAmount = 0.1;
      }

      // Update typed hologram shader uniforms across every AERIS mesh material
      const holoAmpVal =
        smoothAmp + wListen * 0.18 + wThink * 0.22 + wWork * 0.24 + wSuccess * 0.3 + completionPulse * 0.3;
      for (let i = 0; i < proceduralRig.hologramUniforms.length; i++) {
        const target = proceduralRig.hologramUniforms[i];
        target.uTime.value = elapsed;
        target.uAmp.value = holoAmpVal;
        target.uAppear.value = materializeProgress;
      }

      // Projector base + upward holographic beam beneath AERIS
      const hasCustomUploaded = loadedKind !== "procedural";
      proceduralRig.coreGroup.position.y = -1.08;
      proceduralRig.beamMesh.visible = true;
      proceduralRig.bodyGroup.visible = !hasCustomUploaded;

      // Sync voice spatial commands smoothly + materialization settle
      const targetRotRad = THREE.MathUtils.degToRad(st.rotYDeg);
      currentRotOffset = THREE.MathUtils.damp(currentRotOffset, targetRotRad, 6, delta);

      const targetZoom = THREE.MathUtils.clamp(st.zoom, 0.72, 1.85);
      currentZoomScale = THREE.MathUtils.damp(currentZoomScale, targetZoom, 6, delta);

      const clampedX = THREE.MathUtils.clamp(st.offsetX / 240, -0.55, 0.55);
      const clampedY = THREE.MathUtils.clamp(-st.offsetY / 240, -0.3, 0.3);
      proceduralRig.root.position.x = THREE.MathUtils.damp(
        proceduralRig.root.position.x,
        clampedX,
        6,
        delta
      );
      proceduralRig.root.position.y = THREE.MathUtils.damp(
        proceduralRig.root.position.y,
        clampedY,
        6,
        delta
      );
      const materializeScale = 0.88 + materializeProgress * 0.12;
      proceduralRig.root.scale.setScalar(currentZoomScale * materializeScale);

      // Circular 360° auto-orbit pauses cleanly whenever user drags
      controls.autoRotate = Boolean((orbitFlag || st.orbitAuto) && !st.lockedStay && !isUserDragging);
      controls.autoRotateSpeed =
        wThink > 0.25 || wSearch > 0.25 || wWork > 0.25
          ? 2.1
          : wListen > 0.25
          ? 1.35
          : wOffline > 0.5 || wSleep > 0.5
          ? 0.25
          : 0.95;
      controls.update();

      // Core orbital projector rings, plasma tendrils, shell & central orb response
      const ringSpeedMult =
        (1.0 +
          wThink * 1.65 +
          wSearch * 1.35 +
          wWork * 1.85 +
          wLearn * 1.25 +
          wListen * 0.65 +
          wSpeak * 0.75 +
          wSuccess * 1.1 +
          wWake * 1.3 +
          completionPulse * 0.9 -
          wOffline * 0.65 -
          wSleep * 0.72) *
        aeroChoreo.ringSpeedFactor;

      for (let i = 0; i < proceduralRig.coreRings.length; i++) {
        const ring = proceduralRig.coreRings[i];
        const dir = i % 2 === 0 ? 1 : -1;
        ring.rotation.z += delta * (0.35 + i * 0.14) * dir * ringSpeedMult;
        const tiltWave =
          Math.sin(elapsed * (1.2 + i * 0.35) + i) *
          (0.03 + wThink * 0.08 + wSearch * 0.06 + wWork * 0.07 + smoothAmp * 0.05);
        ring.rotation.y = tiltWave * dir;
        if (proceduralRig.coreRingMats[i]) {
          proceduralRig.coreRingMats[i].color.copy(activeCoreColor);
          if (i === 0) proceduralRig.coreRingMats[i].color.lerp(COLOR_COMPLETE, 0.55);
        }
      }

      // Dynamic plasma electrical arc lines in-place update
      const arcEnergy =
        0.012 + wListen * 0.016 + wSearch * 0.022 + wThink * 0.036 + wWork * 0.04 + smoothAmp * 0.045 + wError * 0.03;
      const arcSpeed = 3.2 + wThink * 6.0 + wWork * 7.0 + wSearch * 4.5 + smoothAmp * 8.0;
      for (let a = 0; a < proceduralRig.coreArcLines.length; a++) {
        const arc = proceduralRig.coreArcLines[a];
        const posArr = arc.positions;
        const segCount = posArr.length / 3 - 1;
        for (let s = 0; s <= segCount; s++) {
          const theta = (s / segCount) * Math.PI * 2;
          const jitter =
            Math.sin(theta * 5 + elapsed * arcSpeed + arc.phaseOffset) * arcEnergy +
            Math.cos(theta * 9 - elapsed * (arcSpeed * 1.3)) * (arcEnergy * 0.55);
          const r = arc.baseRadius * (1 + smoothAmp * 0.14 + completionPulse * 0.08) + jitter;
          posArr[s * 3] = Math.cos(theta) * r;
          posArr[s * 3 + 1] = Math.sin(theta * 4 + elapsed * (arcSpeed * 0.8)) * (arcEnergy * 1.4);
          posArr[s * 3 + 2] = Math.sin(theta) * r;
        }
        const attr = arc.line.geometry.getAttribute("position") as THREE.BufferAttribute;
        attr.needsUpdate = true;
        arc.line.rotation.y += delta * (0.9 + a * 0.45) * (a % 2 === 0 ? 1 : -1) * ringSpeedMult;
        arc.mat.color.copy(activeCoreColor);
        arc.mat.opacity = Math.min(
          0.95,
          Math.max(
            0.08,
            0.26 + wListen * 0.25 + wThink * 0.4 + wWork * 0.4 + wSearch * 0.3 + smoothAmp * 0.48 + completionPulse * 0.3 - wOffline * 0.2 - wSleep * 0.22
          )
        );
      }

      // Update radial calibration reticle rotation + 4 upward blue-white plasma lightning micro-arcs
      proceduralRig.reticleDisc.rotation.z -= delta * 0.16 * ringSpeedMult;
      for (let u = 0; u < proceduralRig.upwardBolts.length; u++) {
        const bolt = proceduralRig.upwardBolts[u];
        bolt.line.visible = budget.enableLightning;
        if (!budget.enableLightning) continue;
        const arr = bolt.positions;
        const segs = arr.length / 3 - 1;
        const baseAng = bolt.angle + elapsed * 0.25 * (u % 2 === 0 ? 1 : -1);
        for (let s = 0; s <= segs; s++) {
          const frac = s / segs;
          const r = 0.36 + frac * 0.42;
          const env = Math.sin(frac * Math.PI);
          const sw = Math.sin(frac * 10.0 - elapsed * (5.5 + arcSpeed * 0.35) + bolt.phase) * env * (0.045 + arcEnergy * 1.4);
          const rad = r + Math.cos(frac * 8.0 + elapsed * 6.0 + bolt.phase) * env * (0.03 + arcEnergy);
          arr[s * 3] = Math.cos(baseAng + sw) * rad;
          arr[s * 3 + 1] = 0.02 + frac * 1.25;
          arr[s * 3 + 2] = Math.sin(baseAng + sw) * rad;
        }
        const attr = bolt.line.geometry.getAttribute("position") as THREE.BufferAttribute;
        attr.needsUpdate = true;
        bolt.mat.color.copy(activeCoreColor).lerp(
          boltWhiteTint,
          u % 2 === 0 ? 0.55 : 0.25
        );
        bolt.mat.opacity = Math.min(0.85, Math.max(0.08, 0.32 + smoothAmp * 0.4 + wThink * 0.28 - wOffline * 0.25 - wSleep * 0.28));
      }

      const orbPulse =
        1 +
        Math.sin(elapsed * (2.5 + wListen * 1.8 + wThink * 3.0)) *
          (0.04 + wListen * 0.03 + wThink * 0.04) *
          aeroChoreo.pulseDepthFactor +
        smoothAmp * 0.18 +
        completionPulse * 0.1;
      // Keep the unwanted solid white ball completely hidden
      proceduralRig.coreInnerOrb.visible = false;
      proceduralRig.coreShellMesh.rotation.z += delta * 0.35 * ringSpeedMult;
      proceduralRig.coreShellMesh.scale.setScalar(orbPulse);
      proceduralRig.coreShellMat.color.copy(activeCoreColor);
      proceduralRig.coreShellMat.opacity = Math.min(
        0.9,
        Math.max(
          0.12,
          (0.36 + smoothAmp * 0.26 + wThink * 0.18 + completionPulse * 0.2 - wOffline * 0.14 - wSleep * 0.16) *
            glowMult
        )
      );

      proceduralRig.beamMat.uniforms.uTime.value = elapsed;
      proceduralRig.beamMat.uniforms.uColor.value.copy(activeCoreColor);
      proceduralRig.beamMat.uniforms.uSecondaryColor.value.copy(secondaryHoloColor);
      proceduralRig.beamMat.uniforms.uIntensity.value = Math.min(
        0.85,
        (0.36 + smoothAmp * 0.28 + wListen * 0.12 + wThink * 0.14 + wSuccess * 0.2 + completionPulse * 0.22) *
          Math.max(0.22, 1 - wOffline * 0.72 - wSleep * 0.75) *
          glowMult
      );

      // Periodic upward scan sweep wave + dual-spectrum floor projection pulse
      if (budget.enableScanSweep) {
        const scanCycle = (elapsed * 0.42 * stateParams.scanSpeed * aeroChoreo.scanSpeedFactor) % 1;
        proceduralRig.scanSweepRing.position.y = -0.95 + scanCycle * 2.05;
        proceduralRig.scanSweepRing.scale.setScalar(0.85 + Math.sin(scanCycle * Math.PI) * 0.36);
        proceduralRig.scanSweepMat.color.copy(activeCoreColor).lerp(secondaryHoloColor, scanCycle * 0.6);
        proceduralRig.scanSweepMat.opacity = Math.min(0.85, Math.sin(scanCycle * Math.PI) * (0.44 + smoothAmp * 0.3) * glowMult * aeroChoreo.glowBreathFactor);
        proceduralRig.floorProjectionMat.color.copy(activeCoreColor);
        proceduralRig.floorProjectionMat.opacity = Math.min(0.75, (0.24 + Math.sin(elapsed * 2.0) * 0.06 + smoothAmp * 0.16) * glowMult * aeroChoreo.glowBreathFactor);
        proceduralRig.floorOuterMat.color.copy(secondaryHoloColor);
        proceduralRig.floorOuterMat.opacity = Math.min(0.75, (0.32 + Math.cos(elapsed * 2.4) * 0.08 + smoothAmp * 0.14) * glowMult * aeroChoreo.glowBreathFactor);
      }

      customCoreGroup.rotation.y += delta * 0.35 * ringSpeedMult;
      projectorLight.color.copy(activeCoreColor);
      projectorLight.intensity =
        (2.4 + smoothAmp * 2.4 + wListen * 0.75 + wThink * 1.1 + completionPulse * 1.4) *
        Math.max(0.28, 1 - wOffline * 0.65 - wSleep * 0.7) *
        glowMult *
        aeroChoreo.glowBreathFactor;

      // Orbiting multi-spectrum crystal shards & rising prism particles
      proceduralRig.crystalRingGroup.rotation.y =
        elapsed * (0.28 + wThink * 0.25 + wSearch * 0.22 + wWork * 0.3) + currentRotOffset;
      const crystalChildren = proceduralRig.crystalRingGroup.children;
      for (let idx = 0; idx < crystalChildren.length; idx++) {
        const shard = crystalChildren[idx];
        shard.rotation.y += delta * (0.7 + idx * 0.08) * ringSpeedMult;
        shard.position.y += Math.sin(elapsed * 1.8 + idx) * delta * (0.06 + wThink * 0.06);
      }
      proceduralRig.particlePoints.rotation.y = -elapsed * (0.14 + wSearch * 0.18 + wThink * 0.16) * particleSpeedMult;
      if (holoTheme) {
        proceduralRig.particleMat.color.copy(smoothThemeParticle);
      }
      proceduralRig.particleMat.opacity = Math.min(
        1.0,
        Math.max(0.2, (0.8 + smoothAmp * 0.2 - wOffline * 0.45 - wSleep * 0.5) * glowMult)
      );

      // Natural blink + occasional double-blink cadence
      blinkTimer += delta;
      let blinkAmount = 0;
      if (wSleep > 0.6) {
        blinkAmount = 0.85;
      } else if (blinkTimer >= nextBlinkAt) {
        const bProgress = (blinkTimer - nextBlinkAt) / 0.14;
        if (bProgress <= 1) {
          blinkAmount = Math.sin(bProgress * Math.PI);
        } else if (doubleBlinkArmed && bProgress <= 2.15) {
          if (bProgress >= 1.25) {
            blinkAmount = Math.sin(((bProgress - 1.25) / 0.9) * Math.PI);
          }
        } else {
          blinkTimer = 0;
          nextBlinkAt = 2.4 + ((Math.sin(elapsed * 1.7) + 1) * 0.5) * 2.4;
          doubleBlinkArmed = Math.sin(elapsed * 3.1) > 0.35;
        }
      }

      // Animate active AERIS hologram (procedural / VRM / GLB / Holographic Image)
      if (!hasCustomUploaded) {
        // Posture mode smoothing (hover | walking | sitting | flying) + gesture trigger
        const pMode = st.postureMode ?? "hover";
        postureWalkWeight = THREE.MathUtils.damp(postureWalkWeight, pMode === "walking" ? 1 : 0, 5, delta);
        postureSitWeight = THREE.MathUtils.damp(postureSitWeight, pMode === "sitting" ? 1 : 0, 5, delta);
        postureFlyWeight = THREE.MathUtils.damp(postureFlyWeight, pMode === "flying" ? 1 : 0, 5, delta);

        if (st.gestureTrigger && st.gestureTrigger !== prevGestureTrigger) {
          gestureWavePhase = 1.0;
        }
        prevGestureTrigger = st.gestureTrigger;
        if (gestureWavePhase > 0) {
          gestureWavePhase = Math.max(0, gestureWavePhase - delta * 0.55);
        }

        const walkStride = Math.sin(elapsed * 4.4);
        const walkBob = Math.abs(Math.sin(elapsed * 4.4)) * 0.055;
        const flyAltitude = 0.22 + Math.sin(elapsed * 2.2) * 0.04;
        const sitDrop = -0.22;

        const postureBodyY =
          postureWalkWeight * walkBob +
          postureSitWeight * sitDrop +
          postureFlyWeight * flyAltitude;
        const postureTiltX =
          THREE.MathUtils.degToRad(st.rotXDeg || 0) +
          postureFlyWeight * 0.22 +
          postureWalkWeight * 0.05 -
          postureSitWeight * 0.04;

        // Figure-8 breathing/hover/posture weight shift
        proceduralRig.bodyGroup.rotation.y =
          currentRotOffset +
          Math.sin(elapsed * 0.7) * stateParams.swayAmp +
          postureWalkWeight * walkStride * 0.14;
        proceduralRig.bodyGroup.rotation.x = THREE.MathUtils.damp(
          proceduralRig.bodyGroup.rotation.x,
          postureTiltX,
          6,
          delta
        );
        const hoverRise =
          Math.sin(elapsed * stateParams.hoverSpeed) *
            (stateParams.hoverAmp + aeroChoreo.hoverAmplitude * 0.35) *
            (1 - postureSitWeight * 0.65) +
          smoothAmp * 0.024 +
          Math.sin(completionPulse * Math.PI) * 0.025 -
          (wOffline + wSleep) * 0.04;
        proceduralRig.bodyGroup.position.y = -0.04 + hoverRise + postureBodyY;
        proceduralRig.bodyGroup.position.x =
          Math.sin(elapsed * 0.72) * (stateParams.swayAmp * 0.5) +
          aeroChoreo.swayOffsetX * (1 - postureSitWeight * 0.5) +
          postureWalkWeight * Math.cos(elapsed * 2.2) * 0.06;
        proceduralRig.bodyGroup.rotation.z = aeroChoreo.swayTiltZ * 0.45 * (1 - postureSitWeight * 0.6);

        // Energy Wing Aura + Wing breathing/flutter + multi-feather organic wave ripple
        const wingAngle =
          (stateParams.wingFlutter + postureFlyWeight * 0.26) *
            Math.sin(elapsed * (1.55 + postureFlyWeight * 2.1 + wThink * 0.8 + wLearn * 0.5)) +
          stateParams.wingSpread +
          postureFlyWeight * 0.34 -
          postureSitWeight * 0.16 +
          completionPulse * 0.08;
        proceduralRig.leftWing.rotation.y = 0.26 + wingAngle;
        proceduralRig.rightWing.rotation.y = -0.26 - wingAngle;

        const featherWaveAmp = 0.026 + smoothAmp * 0.032 + postureFlyWeight * 0.055;
        for (let i = 0; i < proceduralRig.leftWingFeathers.length; i++) {
          const wave = Math.sin(elapsed * 2.4 - i * 0.32) * featherWaveAmp;
          proceduralRig.leftWingFeathers[i].rotation.z =
            proceduralRig.leftWingFeatherBaseRotZ[i] + wave;
        }
        for (let i = 0; i < proceduralRig.rightWingFeathers.length; i++) {
          const wave = Math.sin(elapsed * 2.4 - i * 0.32) * featherWaveAmp;
          proceduralRig.rightWingFeathers[i].rotation.z =
            proceduralRig.rightWingFeatherBaseRotZ[i] - wave;
        }

        if (budget.enableWingsGlow) {
          const auraPulse = 0.22 + Math.sin(elapsed * 3.2) * 0.06 + smoothAmp * 0.24 + wSuccess * 0.18 + postureFlyWeight * 0.14;
          wingGlowColor.copy(activeCoreColor).lerp(secondaryHoloColor, 0.38 + 0.22 * Math.sin(elapsed * 1.4));
          proceduralRig.leftWingAuraMat.color.copy(wingGlowColor);
          proceduralRig.rightWingAuraMat.color.copy(wingGlowColor);
          proceduralRig.leftWingAuraMat.opacity = auraPulse;
          proceduralRig.rightWingAuraMat.opacity = auraPulse;
        }

        // Expressive head poise across all 11 states, postures & 8 expressions + voice emphasis nods
        const gestureNod = gestureWavePhase > 0 && st.gestureTrigger === "nod" ? Math.sin(gestureWavePhase * Math.PI * 3) * 0.22 : 0;
        const speechEmphasisNod = smoothAmp > 0.06 ? Math.sin(voicePhase * 0.72) * smoothAmp * 0.075 : 0;
        const targetHeadY =
          Math.sin(elapsed * 0.7) * (0.065 + wSearch * 0.11) +
          stateParams.headTiltY +
          wError * Math.sin(elapsed * 9.0) * 0.08 +
          (smoothAmp > 0.06 ? Math.cos(voicePhase * 0.34) * smoothAmp * 0.05 : 0);
        const targetHeadX =
          Math.sin(elapsed * 1.1) * 0.03 +
          stateParams.headTiltX +
          gestureNod +
          speechEmphasisNod -
          postureFlyWeight * 0.14 +
          Math.sin(completionPulse * Math.PI) * 0.09;
        const targetHeadZ =
          stateParams.headTiltZ +
          Math.sin(elapsed * 0.85) * 0.025 +
          postureWalkWeight * walkStride * 0.04 +
          (smoothAmp > 0.05 ? Math.sin(voicePhase * 0.28) * smoothAmp * 0.035 : 0);

        proceduralRig.headGroup.rotation.y = THREE.MathUtils.damp(
          proceduralRig.headGroup.rotation.y,
          targetHeadY,
          8,
          delta
        );
        proceduralRig.headGroup.rotation.x = THREE.MathUtils.damp(
          proceduralRig.headGroup.rotation.x,
          targetHeadX,
          8,
          delta
        );
        proceduralRig.headGroup.rotation.z = THREE.MathUtils.damp(
          proceduralRig.headGroup.rotation.z,
          targetHeadZ,
          8,
          delta
        );

        proceduralRig.haloGroup.rotation.y = elapsed * (0.65 + wThink * 0.8 + wWork * 0.9 + smoothAmp * 0.65 + postureFlyWeight * 0.7);
        proceduralRig.haloGroup.rotation.z = Math.sin(elapsed * 0.9) * (0.04 + smoothAmp * 0.06);
        proceduralRig.hairBackGroup.rotation.x =
          Math.sin(elapsed * (1.6 + wThink * 0.6)) * 0.045 + smoothAmp * 0.04 + postureFlyWeight * 0.16;
        proceduralRig.hairBackGroup.rotation.z =
          Math.sin(elapsed * 0.72 - 0.5) * 0.035 + Math.cos(elapsed * 1.3) * smoothAmp * 0.018;
        const hairStrandSwayAmp = 0.024 + postureFlyWeight * 0.048 + smoothAmp * 0.028;
        for (let i = 0; i < proceduralRig.backHairStrands.length; i++) {
          proceduralRig.backHairStrands[i].rotation.x =
            proceduralRig.backHairBaseRotX[i] +
            Math.sin(elapsed * 2.1 + i * 0.55) * hairStrandSwayAmp;
        }

        // Expressive conversational arm & hand gestures + walking swing + wave
        const gestureWave = Math.sin(elapsed * (1.3 + stateParams.gestureEnergy)) * (0.05 + stateParams.gestureEnergy * 0.12);
        const waveRaise = gestureWavePhase > 0 && st.gestureTrigger !== "nod"
          ? -0.95 + Math.sin(elapsed * 10) * 0.28
          : 0;
        const walkRightArm = postureWalkWeight * (-walkStride * 0.42);
        const walkLeftArm = postureWalkWeight * (walkStride * 0.42);
        const sitArmRest = postureSitWeight * -0.28;
        const flyArmSweep = postureFlyWeight * 0.34;

        proceduralRig.rightArm.rotation.x = THREE.MathUtils.damp(
          proceduralRig.rightArm.rotation.x,
          -0.08 + gestureWave + waveRaise + walkRightArm + sitArmRest + flyArmSweep - smoothAmp * 0.22 - wListen * 0.1 - wSuccess * 0.18 + (wOffline + wSleep) * 0.14,
          9,
          delta
        );
        proceduralRig.leftArm.rotation.x = THREE.MathUtils.damp(
          proceduralRig.leftArm.rotation.x,
          0.04 + Math.cos(elapsed * 1.2) * (0.03 + stateParams.gestureEnergy * 0.06) + walkLeftArm + sitArmRest + flyArmSweep - smoothAmp * 0.08,
          9,
          delta
        );

        // Eye luminescence, dual-axis eye gaze saccades, double-blink & smoothly damped expression brows
        proceduralRig.eyeMat.color.copy(activeCoreColor).lerp(COLOR_COMPLETE, 0.45);
        const eyeBaseY = budget.enableFacialExpressions ? stateParams.eyeScaleY : 1.25;
        const eyeTargetY = THREE.MathUtils.lerp(eyeBaseY, 0.06, blinkAmount);
        proceduralRig.leftEye.scale.y = THREE.MathUtils.damp(proceduralRig.leftEye.scale.y, eyeTargetY, 26, delta);
        proceduralRig.rightEye.scale.y = THREE.MathUtils.damp(proceduralRig.rightEye.scale.y, eyeTargetY, 26, delta);

        const saccadeX =
          Math.sin(elapsed * 1.9) * 0.0022 +
          Math.sin(elapsed * 4.3) * 0.0008 +
          (wThink > 0.3 ? 0.0038 : wListen > 0.3 ? -0.001 : 0);
        const saccadeY =
          Math.cos(elapsed * 1.35) * 0.0014 +
          (wThink > 0.3 ? 0.0024 : wSleep > 0.4 ? -0.002 : 0);
        proceduralRig.leftEye.position.x = -0.055 + saccadeX;
        proceduralRig.rightEye.position.x = 0.055 + saccadeX;
        proceduralRig.leftEye.position.y = 0.008 + saccadeY;
        proceduralRig.rightEye.position.y = 0.008 + saccadeY;

        const browSpeechLift = smoothAmp * 0.0065;
        const browOffsetY = (budget.enableFacialExpressions ? stateParams.browOffsetY : 0) + browSpeechLift;
        const browTilt = budget.enableFacialExpressions ? stateParams.browTilt : 0;
        proceduralRig.leftBrow.position.y = THREE.MathUtils.damp(proceduralRig.leftBrow.position.y, 0.046 + browOffsetY, 12, delta);
        proceduralRig.rightBrow.position.y = THREE.MathUtils.damp(proceduralRig.rightBrow.position.y, 0.046 + browOffsetY, 12, delta);
        proceduralRig.leftBrow.rotation.z = THREE.MathUtils.damp(proceduralRig.leftBrow.rotation.z, Math.PI / 2 + 0.08 + browTilt, 12, delta);
        proceduralRig.rightBrow.rotation.z = THREE.MathUtils.damp(proceduralRig.rightBrow.rotation.z, Math.PI / 2 - 0.08 - browTilt, 12, delta);

        // Multi-formant voice-synchronized lip sync (jaw open + vowel round/spread + plosive snap)
        if (smoothAmp > 0.022) {
          const fJaw = Math.abs(Math.sin(voicePhase));
          const fVowel = Math.abs(Math.cos(voicePhase * 1.63));
          const fPlosive = Math.pow(Math.abs(Math.sin(voicePhase * 2.41)), 3);
          const syllableWave = fJaw * 0.56 + fVowel * 0.28 + fPlosive * 0.16;
          const mouthOpen = 0.42 + syllableWave * smoothAmp * 2.45;
          const vowelSpread = (fVowel - fJaw) * smoothAmp * 0.26;
          const mouthWidth = Math.max(0.72, (budget.enableFacialExpressions ? stateParams.mouthWidth : 1) + vowelSpread);
          proceduralRig.mouthMesh.scale.x = THREE.MathUtils.damp(proceduralRig.mouthMesh.scale.x, mouthWidth, 22, delta);
          proceduralRig.mouthMesh.scale.y = THREE.MathUtils.damp(proceduralRig.mouthMesh.scale.y, mouthOpen, 24, delta);
        } else {
          const exprWidth = budget.enableFacialExpressions ? stateParams.mouthWidth : 1;
          const exprCurve = budget.enableFacialExpressions ? Math.max(0.32, 0.45 + Math.abs(stateParams.mouthSmile) * 0.35) : 0.45;
          proceduralRig.mouthMesh.scale.x = THREE.MathUtils.damp(proceduralRig.mouthMesh.scale.x, exprWidth, 14, delta);
          proceduralRig.mouthMesh.scale.y = THREE.MathUtils.damp(
            proceduralRig.mouthMesh.scale.y,
            exprCurve + completionPulse * 0.25,
            14,
            delta
          );
        }
      } else if (loadedKind === "image") {
        externalGroup.rotation.y = currentRotOffset;
        externalGroup.position.y =
          Math.sin(elapsed * stateParams.hoverSpeed) * stateParams.hoverAmp +
          smoothAmp * 0.022 +
          Math.sin(completionPulse * Math.PI) * 0.03;
        if (activeHoloImageMat) {
          if (activeHoloImageMat.uniforms.uTime) activeHoloImageMat.uniforms.uTime.value = elapsed;
          if (activeHoloImageMat.uniforms.uAmp) {
            activeHoloImageMat.uniforms.uAmp.value = smoothAmp + completionPulse * 0.25;
          }
        }
      } else if (activeVrm) {
        activeVrm.scene.rotation.y = currentRotOffset;
        const chest = activeVrm.humanoid?.getNormalizedBoneNode(
          VRMHumanBoneName.Chest
        );
        if (chest) {
          chest.rotation.x = Math.sin(elapsed * 1.6) * 0.025 + wListen * 0.02 - (wOffline + wSleep) * 0.04;
        }
        const head = activeVrm.humanoid?.getNormalizedBoneNode(
          VRMHumanBoneName.Head
        );
        if (head) {
          head.rotation.y =
            Math.sin(elapsed * 0.65) * (0.075 + wSearch * 0.09) +
            stateParams.headTiltY +
            wError * Math.sin(elapsed * 9.0) * 0.06;
          head.rotation.x =
            Math.sin(elapsed * 1.1) * 0.03 +
            stateParams.headTiltX +
            Math.sin(completionPulse * Math.PI) * 0.07;
          head.rotation.z = stateParams.headTiltZ;
        }

        const em = activeVrm.expressionManager;
        if (em) {
          em.setValue(VRMExpressionPresetName.Blink, blinkAmount);
          const speakingActive = smoothAmp > 0.025;
          const aa = speakingActive ? Math.min(1, Math.abs(Math.sin(voicePhase)) * smoothAmp * 1.55) : 0;
          const oh = speakingActive ? Math.min(0.65, Math.abs(Math.cos(voicePhase * 0.7)) * smoothAmp * 1.1) : 0;
          const ee = speakingActive ? Math.min(0.45, Math.abs(Math.sin(voicePhase * 1.45)) * smoothAmp * 0.8) : 0;
          em.setValue(VRMExpressionPresetName.Aa, aa);
          em.setValue(VRMExpressionPresetName.Ou, oh);
          em.setValue(VRMExpressionPresetName.Ee, ee);

          if (budget.enableFacialExpressions) {
            em.setValue(
              VRMExpressionPresetName.Happy,
              activeExpression === "excited"
                ? 0.85
                : activeExpression === "happy"
                ? 0.55
                : Math.min(0.55, completionPulse * 0.55)
            );
            em.setValue(VRMExpressionPresetName.Sad, activeExpression === "sad" ? 0.65 : 0);
            em.setValue(
              VRMExpressionPresetName.Angry,
              activeExpression === "serious" ? 0.35 : 0
            );
            em.setValue(
              VRMExpressionPresetName.Surprised,
              activeExpression === "curious" || activeExpression === "confused" ? 0.4 : 0
            );
            em.setValue(
              VRMExpressionPresetName.Relaxed,
              activeExpression === "normal" ? wListen * 0.25 + 0.1 : 0.05
            );
          }
        }
        activeVrm.update(delta);
      } else if (activeMixer) {
        externalGroup.rotation.y = currentRotOffset;
        activeMixer.update(delta);
      }

      // Update attached companion 3D hologram (smooth rotation, float, opacity, holographic scan pulse)
      const companionSpec = livePropsRef.current.attachedHologram;
      if (companionSpec && companionSpec.enabled && attachedSpinGroup.children.length > 0) {
        attachedGroup.visible = true;
        attachedGroup.position.set(
          companionSpec.offsetX,
          companionSpec.offsetY + Math.sin(elapsed * 1.45) * 0.055,
          companionSpec.offsetZ
        );
        attachedGroup.scale.setScalar(companionSpec.scale);
        attachedSpinGroup.rotation.y += delta * (companionSpec.rotationSpeed ?? 0.34);
        attachedRingMat.opacity =
          (0.28 + Math.sin(elapsed * 2.2) * 0.08 + smoothAmp * 0.18) *
          Math.max(0.2, companionSpec.opacity ?? 0.9);
        const userOp = Math.max(0.18, Math.min(1, companionSpec.opacity ?? 0.9));
        for (let i = 0; i < attachedOpacityMaterials.length; i++) {
          const entry = attachedOpacityMaterials[i];
          entry.mat.opacity = entry.baseOpacity * userOp;
        }
        for (let i = 0; i < attachedUniformTargets.length; i++) {
          const u = attachedUniformTargets[i];
          u.uTime.value = elapsed;
          u.uAmp.value = smoothAmp + completionPulse * 0.3;
          u.uAppear.value = 1;
        }
        if (attachedMixer) {
          attachedMixer.update(delta);
        }
      } else {
        attachedGroup.visible = false;
      }

      renderer.render(scene, camera);
      scheduleNextFrame();
    }

    scheduleNextFrame();

    return () => {
      disposed = true;
      stopLoop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      io?.disconnect();
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      controls.dispose();
      ro?.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);

      reloadCompanionRef.current = null;
      if (activeMixer) activeMixer.stopAllAction();
      if (attachedMixer) attachedMixer.stopAllAction();
      if (activeVrm) VRMUtils.deepDispose(activeVrm.scene);
      disposeObject3D(attachedSpinGroup);
      attachedBaseRing.geometry.dispose();
      attachedRingMat.dispose();
      disposeObjectTree(customCoreGroup);
      disposeObjectTree(externalGroup);
      disposeObjectTree(proceduralRig.root);
      proceduralRig.particleTex.dispose();
      proceduralRig.reticleTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [customModel, customCoreVisual]);

  // Reload companion 3D object seamlessly when user replaces/removes/toggles it
  useEffect(() => {
    if (reloadCompanionRef.current) {
      reloadCompanionRef.current(attachedHologram ?? null);
    }
  }, [attachedAssetKey]);

  return (
    <div className="relative h-full w-full select-none overflow-hidden">
      <div
        ref={mountRef}
        data-testid="aeris-hologram-3d-canvas"
        data-aether-state={activity}
        data-expression={resolvedExpression}
        data-posture={aerisState.postureMode ?? "hover"}
        data-quality={resolvedQualityTier}
        data-model-type={modelTypeAttr}
        data-camera-preset={cameraPreset}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        style={{ touchAction: "none" }}
      />
      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#02040a]/95 text-xs text-sky-200">
          Restoring 3D hologram context...
        </div>
      )}
    </div>
  );
};
