import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  AetherActivityState,
  AnimationSettingsState,
  HologramCameraPreset,
} from "../types/aether";
import {
  DEFAULT_ANIMATION_SETTINGS,
  detectSoftwareWebGL,
  getCoreOrbStateParams,
  resolveAnimationBudget,
} from "../utils/aether3dAnimation";
import { AerisSpatialState } from "../utils/aerisVoiceCommands";
import { StoredCoreVisual } from "../utils/assetStorage";
import {
  type AutoChoreographyFrame,
  type HologramLayerState,
  sampleAutoChoreography,
  sampleHologramPalette,
} from "../utils/hologramTheme";

interface AetherCoreOrb3DProps {
  activity: AetherActivityState;
  speechAmplitude: number;
  aerisState: AerisSpatialState;
  autoOrbit: boolean;
  cameraPreset?: HologramCameraPreset;
  resetSignal?: number;
  customCoreVisual?: StoredCoreVisual | null;
  animationSettings?: AnimationSettingsState;
  hologramLayer?: HologramLayerState;
  onModelStatusChange?: (status: {
    loadedType: "procedural" | "vrm" | "glb" | "image";
    modelName: string;
    error?: string;
  }) => void;
}

interface RadialArcBolt {
  line: THREE.Line;
  positions: Float32Array;
  material: THREE.LineBasicMaterial;
  angleTheta: number;
  anglePhi: number;
  outerRadius: number;
  phase: number;
  isBranch: boolean;
  parentIndex: number;
}

interface ContainmentArc {
  line: THREE.Line;
  positions: Float32Array;
  material: THREE.LineBasicMaterial;
  baseRadius: number;
  phaseOffset: number;
}

interface OrbitalRingItem {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  nodeMats: THREE.MeshBasicMaterial[];
  baseRx: number;
  baseRy: number;
  baseRz: number;
  speedZ: number;
  speedY: number;
  wobbleAmp: number;
  wobbleFreq: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  progress: number;
  active: boolean;
}

interface EnergyStreamItem {
  line: THREE.Line;
  positions: Float32Array;
  material: THREE.LineBasicMaterial;
  tiltX: number;
  tiltZ: number;
  baseRadius: number;
  phaseOffset: number;
  speedMult: number;
}

function createCoreGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
    grad.addColorStop(0.16, "rgba(224, 242, 254, 0.96)");
    grad.addColorStop(0.36, "rgba(56, 189, 248, 0.68)");
    grad.addColorStop(0.66, "rgba(99, 102, 241, 0.22)");
    grad.addColorStop(1.0, "rgba(2, 6, 23, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
    grad.addColorStop(0.35, "rgba(186, 230, 253, 0.85)");
    grad.addColorStop(0.7, "rgba(56, 189, 248, 0.28)");
    grad.addColorStop(1.0, "rgba(2, 6, 23, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function disposeMaterialAndMaps(mat: THREE.Material): void {
  const stdMat = mat as THREE.MeshStandardMaterial;
  if (stdMat.map) stdMat.map.dispose();
  mat.dispose();
}

function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i++) disposeMaterialAndMaps(mat[i]);
    } else if (mat) {
      disposeMaterialAndMaps(mat);
    }
  });
}

function fitCoreAsset(obj: THREE.Object3D, span: number): void {
  obj.position.set(0, 0, 0);
  obj.scale.setScalar(1);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  obj.scale.setScalar(span / maxDim);
  obj.updateMatrixWorld(true);
  box.setFromObject(obj);
  box.getCenter(center);
  obj.position.sub(center);
  obj.updateMatrixWorld(true);
}

function getCoreCameraPose(
  preset: HologramCameraPreset,
  aspect: number
): { pos: [number, number, number]; target: [number, number, number] } {
  const portraitScale = aspect < 1 ? Math.min(1.42, 1 + (1 - aspect) * 0.65) : 1;
  switch (preset) {
    case "closeup":
      return {
        pos: [0.15, 0.1, 2.35 * portraitScale],
        target: [0, 0, 0],
      };
    case "three_quarter":
      return {
        pos: [1.55 * portraitScale, 0.65, 3.05 * portraitScale],
        target: [0, 0, 0],
      };
    case "fullbody":
      return {
        pos: [0, 0.16, 4.1 * portraitScale],
        target: [0, 0, 0],
      };
    case "front":
    default:
      return {
        pos: [0, 0.08, 3.35 * portraitScale],
        target: [0, 0, 0],
      };
  }
}

export const AetherCoreOrb3D: React.FC<AetherCoreOrb3DProps> = ({
  activity,
  speechAmplitude,
  aerisState,
  autoOrbit,
  cameraPreset = "front",
  resetSignal = 0,
  customCoreVisual = null,
  animationSettings = DEFAULT_ANIMATION_SETTINGS,
  hologramLayer,
  onModelStatusChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [modelTypeAttr, setModelTypeAttr] = useState<string>("procedural");

  const isMobileViewport =
    typeof window !== "undefined" ? window.innerWidth < 640 : false;
  const resolvedTier = resolveAnimationBudget(
    animationSettings,
    isMobileViewport,
    false
  ).tier;

  const livePropsRef = useRef({
    activity,
    speechAmplitude,
    aerisState,
    autoOrbit,
    cameraPreset,
    resetSignal,
    animationSettings,
    hologramLayer,
  });
  livePropsRef.current = {
    activity,
    speechAmplitude,
    aerisState,
    autoOrbit,
    cameraPreset,
    resetSignal,
    animationSettings,
    hologramLayer,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let isPageHidden =
      typeof document !== "undefined" ? document.visibilityState === "hidden" : false;
    let isOffscreen = false;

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
      renderer.toneMappingExposure = 1.18;
    } catch {
      onModelStatusChange?.({
        loadedType: "procedural",
        modelName: "AETHER Core",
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

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const width = Math.max(280, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    const initAspect = width / height;
    const initPose = getCoreCameraPose(livePropsRef.current.cameraPreset, initAspect);
    const camera = new THREE.PerspectiveCamera(42, initAspect, 0.1, 45);
    camera.position.set(...initPose.pos);

    const hemiLight = new THREE.HemisphereLight(0xbfe8ff, 0x050b1f, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.35);
    keyLight.position.set(2.8, 3.0, 3.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    fillLight.position.set(-2.8, 1.0, 2.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 1.35);
    rimLight.position.set(0.2, -2.2, -2.8);
    scene.add(rimLight);

    const coreLight = new THREE.PointLight(0x38bdf8, 3.6, 9.5);
    coreLight.position.set(0, 0, 0);
    scene.add(coreLight);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Multi-Layered Central Nucleus + Volumetric Blue-White Plasma Core + Corona
    const glowTex = createCoreGlowTexture();
    const particleGlowTex = createSoftParticleTexture();

    const coronaSpriteMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coronaSprite = new THREE.Sprite(coronaSpriteMat);
    coronaSprite.scale.set(1.38, 1.38, 1);
    root.add(coronaSprite);

    // Volumetric blue-white angular god-ray halo behind the core (single draw call, zero bloom cost)
    const godRayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.45 },
        uColor: { value: new THREE.Color(0x38bdf8) },
        uCoreWhite: { value: new THREE.Color(0xf0f9ff) },
        uOpacity: { value: 0.36 },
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
        uniform float uEnergy;
        uniform vec3 uColor;
        uniform vec3 uCoreWhite;
        uniform float uOpacity;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ang = atan(p.y, p.x);
          float raysA = pow(0.5 + 0.5 * sin(ang * 8.0 + uTime * 0.45), 3.0);
          float raysB = pow(0.5 + 0.5 * cos(ang * 14.0 - uTime * 0.72), 4.0);
          float radial = pow(1.0 - r, 2.35) * smoothstep(0.06, 0.24, r);
          float centerBloom = exp(-r * r * 7.5);
          float beam = radial * (0.28 + raysA * 0.48 + raysB * 0.36) * (0.75 + uEnergy * 0.55);
          vec3 col = mix(uColor, uCoreWhite, clamp(centerBloom * 0.9 + raysB * 0.25, 0.0, 1.0));
          gl_FragColor = vec4(col, clamp((beam + centerBloom * 0.32) * uOpacity, 0.0, 0.95));
        }
      `,
    });
    const godRayPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), godRayMat);
    root.add(godRayPlane);

    const nucleusMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const nucleusMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 24, 24),
      nucleusMat
    );
    root.add(nucleusMesh);

    // Deep abyssal dark-blue/black inner core shell for rich futuristic contrast
    const abyssCoreMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.45 },
        uOpacity: { value: 0.96 },
        uAbyssColor: { value: new THREE.Color(0x020818) },
        uVeinColor: { value: new THREE.Color(0x38bdf8) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        uniform float uTime;
        uniform float uEnergy;
        uniform float uOpacity;
        uniform vec3 uAbyssColor;
        uniform vec3 uVeinColor;
        void main() {
          float rim = pow(1.0 - abs(vNormal.z), 2.4);
          float vein = sin(vPos.x * 16.0 + uTime * 2.5) * cos(vPos.y * 15.0 - uTime * 2.0) * sin(vPos.z * 16.0 + uTime * 2.2);
          float veinMask = smoothstep(0.32, 0.78, vein);
          vec3 col = mix(uAbyssColor, uVeinColor * 1.15, veinMask * (0.28 + uEnergy * 0.35) + rim * 0.55);
          gl_FragColor = vec4(col, uOpacity);
        }
      `,
    });
    const abyssCoreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.245, 32, 32),
      abyssCoreMat
    );
    root.add(abyssCoreMesh);

    const plasmaMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.45 },
        uOpacity: { value: 0.96 },
        uPrimaryColor: { value: new THREE.Color(0x38bdf8) },
        uSecondaryColor: { value: new THREE.Color(0xffffff) },
        uAccentColor: { value: new THREE.Color(0x818cf8) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        uniform float uTime;
        uniform float uEnergy;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          float pulse = sin(position.x * 6.5 + uTime * 2.6)
                      * cos(position.y * 6.2 - uTime * 2.1)
                      * sin(position.z * 6.8 + uTime * 1.9);
          float harmonic = cos(position.y * 11.0 - uTime * 3.8) * sin(position.x * 9.5 + uTime * 3.1);
          vec3 displaced = position + normal * ((pulse * 0.72 + harmonic * 0.28) * (0.015 + uEnergy * 0.034));
          vPos = displaced;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        uniform float uTime;
        uniform float uEnergy;
        uniform float uOpacity;
        uniform vec3 uPrimaryColor;
        uniform vec3 uSecondaryColor;
        uniform vec3 uAccentColor;
        void main() {
          float swirlA = sin(vPos.y * 9.5 + uTime * 3.2)
                       + cos(vPos.x * 8.5 - uTime * 2.6)
                       + sin(vPos.z * 9.5 + uTime * 3.0);
          float swirlB = sin(vPos.x * 14.0 - uTime * 4.4) * cos(vPos.z * 13.0 + uTime * 3.6);
          float fineArc = pow(0.5 + 0.5 * sin(vPos.y * 22.0 + vPos.x * 18.0 - uTime * 5.8), 6.0);
          float plasmaBand = smoothstep(-0.92, 1.55, swirlA + swirlB * 0.58 + uEnergy * 0.72);
          float centerHot = pow(abs(vNormal.z), 1.65);
          float rim = pow(1.0 - abs(vNormal.z), 2.0);
          vec3 deepSapphire = mix(vec3(0.02, 0.14, 0.42), uPrimaryColor * 0.85, 0.55);
          vec3 baseCol = mix(deepSapphire, uAccentColor * 1.18, smoothstep(-0.6, 0.8, swirlB) * 0.42);
          vec3 col = mix(baseCol, uSecondaryColor * 1.52, clamp(centerHot * 0.68 + plasmaBand * 0.44 + fineArc * 0.45, 0.0, 1.0));
          col += mix(uSecondaryColor, uAccentColor, 0.22) * rim * (0.68 + uEnergy * 0.68);
          float alpha = clamp((plasmaBand * 0.58 + rim * 0.7 + centerHot * 0.36 + fineArc * 0.35) * uOpacity, 0.0, 1.0);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const plasmaCoreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.33, 40, 40),
      plasmaMat
    );
    root.add(plasmaCoreMesh);

    // 2. Dual Volumetric Fresnel Plasma Shells + Radial Energy Wave Disc
    const innerFresnelMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 2.6 },
        uColor: { value: new THREE.Color(0xbae6fd) },
        uAccent: { value: new THREE.Color(0x38bdf8) },
        uOpacity: { value: 0.55 },
      },
      vertexShader: `
        varying vec3 vViewNormal;
        varying vec3 vLocalPos;
        void main() {
          vViewNormal = normalize(normalMatrix * normal);
          vLocalPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vViewNormal;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uPower;
        uniform vec3 uColor;
        uniform vec3 uAccent;
        uniform float uOpacity;
        void main() {
          float fresnel = pow(1.0 - clamp(abs(vViewNormal.z), 0.0, 1.0), uPower);
          float helix = 0.5 + 0.5 * sin(vLocalPos.x * 14.0 + vLocalPos.y * 16.0 + uTime * 5.0);
          vec3 col = mix(uAccent, uColor, helix * 0.6);
          gl_FragColor = vec4(col, fresnel * uOpacity);
        }
      `,
    });
    const innerFresnelShellMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 32, 32),
      innerFresnelMat
    );
    root.add(innerFresnelShellMesh);

    const fresnelMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 2.25 },
        uColor: { value: new THREE.Color(0x38bdf8) },
        uAccent: { value: new THREE.Color(0xa78bfa) },
        uOpacity: { value: 0.76 },
      },
      vertexShader: `
        varying vec3 vViewNormal;
        varying vec3 vLocalPos;
        void main() {
          vViewNormal = normalize(normalMatrix * normal);
          vLocalPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vViewNormal;
        varying vec3 vLocalPos;
        uniform float uTime;
        uniform float uPower;
        uniform vec3 uColor;
        uniform vec3 uAccent;
        uniform float uOpacity;
        void main() {
          float fresnel = pow(1.0 - clamp(abs(vViewNormal.z), 0.0, 1.0), uPower);
          float wave = 0.5 + 0.5 * sin(vLocalPos.y * 18.0 - uTime * 4.5 + vLocalPos.x * 6.0);
          vec3 rimCol = mix(uColor, uAccent, wave * 0.28);
          float scan = 0.88 + 0.12 * sin(vLocalPos.y * 28.0 - uTime * 5.2);
          gl_FragColor = vec4(rimCol * scan, fresnel * uOpacity);
        }
      `,
    });
    const fresnelShellMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 36, 36),
      fresnelMat
    );
    root.add(fresnelShellMesh);

    // Volumetric radial energy wave ripple plane around the core equator
    const waveDiscMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.5 },
        uColor: { value: new THREE.Color(0x38bdf8) },
        uOpacity: { value: 0.45 },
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
        uniform float uEnergy;
        uniform vec3 uColor;
        uniform float uOpacity;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0 || r < 0.25) discard;
          float ripple = 0.5 + 0.5 * sin(r * 22.0 - uTime * (4.2 + uEnergy * 3.0));
          float ringMask = smoothstep(0.25, 0.48, r) * (1.0 - smoothstep(0.74, 1.0, r));
          float alpha = ringMask * pow(ripple, 2.2) * uOpacity;
          gl_FragColor = vec4(uColor * (0.9 + uEnergy * 0.5), alpha);
        }
      `,
    });
    const waveDiscMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 2.45), waveDiscMat);
    waveDiscMesh.rotation.x = Math.PI / 2 - 0.22;
    root.add(waveDiscMesh);

    // Camera-facing luminous double containment ring + tick accent ring
    const containmentRingGroup = new THREE.Group();
    const primaryContainmentMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const primaryContainmentRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.64, 0.017, 16, 96),
      primaryContainmentMat
    );
    containmentRingGroup.add(primaryContainmentRing);

    const innerContainmentMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerContainmentRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.0085, 12, 84),
      innerContainmentMat
    );
    containmentRingGroup.add(innerContainmentRing);

    const outerHaloMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerHaloRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.0045, 8, 84),
      outerHaloMat
    );
    containmentRingGroup.add(outerHaloRing);
    root.add(containmentRingGroup);

    // 2B. Machined Dark-Titanium PBR Gimbal Containment Cage (catches RoomEnvironment reflections)
    const gimbalGroup = new THREE.Group();
    const titaniumMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      anisotropy: 0.65,
      emissive: 0x082f49,
      emissiveIntensity: 0.28,
      envMapIntensity: 1.45,
    });
    const emitterCoreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cageGeo = new THREE.TorusGeometry(0.84, 0.015, 10, 48, Math.PI * 0.72);
    const arcOffsets: Array<[number, number, number]> = [
      [0.35, 0.0, 0.22],
      [0.35, Math.PI, -0.22],
      [Math.PI / 2 - 0.18, 0.4, 0.9],
      [Math.PI / 2 - 0.18, Math.PI + 0.4, 0.9],
    ];
    for (let i = 0; i < arcOffsets.length; i++) {
      const seg = new THREE.Mesh(cageGeo, titaniumMat);
      seg.rotation.set(arcOffsets[i][0], arcOffsets[i][1], arcOffsets[i][2]);
      gimbalGroup.add(seg);
    }
    const boltGeo = new THREE.BoxGeometry(0.055, 0.032, 0.042);
    const tipGeo = new THREE.SphereGeometry(0.018, 10, 10);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const bracket = new THREE.Group();
      const body = new THREE.Mesh(boltGeo, titaniumMat);
      body.position.set(Math.cos(ang) * 0.84, Math.sin(ang) * 0.84, 0);
      body.rotation.z = ang;
      bracket.add(body);
      const tip = new THREE.Mesh(tipGeo, emitterCoreMat);
      tip.position.set(Math.cos(ang) * 0.8, Math.sin(ang) * 0.8, 0);
      bracket.add(tip);
      gimbalGroup.add(bracket);
    }
    const latticeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const latticeMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.51, 1), latticeMat);
    gimbalGroup.add(latticeMesh);
    root.add(gimbalGroup);

    // Custom Core Upload Mount Group
    const customCoreGroup = new THREE.Group();
    root.add(customCoreGroup);

    const loadCustomCore = async (coreData: StoredCoreVisual | null) => {
      while (customCoreGroup.children.length > 0) {
        const ch = customCoreGroup.children[0];
        customCoreGroup.remove(ch);
        disposeObjectTree(ch);
      }
      plasmaCoreMesh.visible = true;
      abyssCoreMesh.visible = true;
      nucleusMesh.visible = true;
      coronaSprite.visible = true;
      innerFresnelShellMesh.visible = true;
      fresnelShellMesh.visible = true;

      if (!coreData) {
        setModelTypeAttr("procedural");
        onModelStatusChange?.({
          loadedType: "procedural",
          modelName: "AETHER Core",
        });
        return;
      }

      try {
        if (coreData.format === "image" && coreData.dataUrl) {
          const tex = await new THREE.TextureLoader().loadAsync(coreData.dataUrl);
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          const mat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            side: THREE.DoubleSide,
          });
          const plane = new THREE.Mesh(new THREE.CircleGeometry(0.45, 48), mat);
          customCoreGroup.add(plane);
          plasmaCoreMesh.visible = false;
          abyssCoreMesh.visible = false;
          nucleusMesh.visible = false;
          coronaSprite.visible = false;
          setModelTypeAttr("image");
          onModelStatusChange?.({
            loadedType: "image",
            modelName: coreData.name,
          });
        } else if (coreData.format === "glb" && coreData.buffer) {
          const loader = new GLTFLoader();
          const gltf = await loader.parseAsync(coreData.buffer.slice(0), "");
          if (disposed) return;
          fitCoreAsset(gltf.scene, 0.88);
          customCoreGroup.add(gltf.scene);
          plasmaCoreMesh.visible = false;
          abyssCoreMesh.visible = false;
          nucleusMesh.visible = false;
          coronaSprite.visible = false;
          setModelTypeAttr("glb");
          onModelStatusChange?.({
            loadedType: "glb",
            modelName: coreData.name,
          });
        }
      } catch {
        plasmaCoreMesh.visible = true;
        abyssCoreMesh.visible = true;
        nucleusMesh.visible = true;
        coronaSprite.visible = true;
        setModelTypeAttr("procedural");
        onModelStatusChange?.({
          loadedType: "procedural",
          modelName: "AETHER Core",
        });
      }
    };

    void loadCustomCore(customCoreVisual);

    // 3. Multi-Layered Gyroscopic Orbital Energy Rings + Dual Energy Nodes
    const ringsGroup = new THREE.Group();
    root.add(ringsGroup);
    const orbitalRings: OrbitalRingItem[] = [];
    const ringSpecs = [
      { r: 0.78, tube: 0.011, rx: 0.45, ry: 0.22, rz: 0.0, opacity: 0.88, sz: 0.48, sy: -0.14, wAmp: 0.09, wFreq: 1.1 },
      { r: 0.94, tube: 0.009, rx: -0.68, ry: 0.55, rz: 0.2, opacity: 0.74, sz: -0.62, sy: 0.18, wAmp: 0.11, wFreq: 0.9 },
      { r: 1.11, tube: 0.008, rx: 1.05, ry: -0.44, rz: -0.3, opacity: 0.6, sz: 0.74, sy: -0.22, wAmp: 0.08, wFreq: 1.3 },
      { r: 1.26, tube: 0.0065, rx: 1.48, ry: 0.24, rz: 0.4, opacity: 0.46, sz: -0.82, sy: 0.16, wAmp: 0.1, wFreq: 0.85 },
      { r: 1.42, tube: 0.005, rx: -0.32, ry: -0.82, rz: 0.65, opacity: 0.34, sz: 0.54, sy: -0.25, wAmp: 0.07, wFreq: 1.05 },
    ];
    for (let i = 0; i < ringSpecs.length; i++) {
      const spec = ringSpecs[i];
      const ringContainer = new THREE.Group();
      ringContainer.rotation.set(spec.rx, spec.ry, spec.rz);

      const rMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xe0f2fe : i % 2 === 1 ? 0x38bdf8 : 0x818cf8,
        transparent: true,
        opacity: spec.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(spec.r, spec.tube, 12, 92),
        rMat
      );
      ringContainer.add(ring);

      const nodeMats: THREE.MeshBasicMaterial[] = [];
      const nodeCount = i < 3 ? 2 : 1;
      for (let n = 0; n < nodeCount; n++) {
        const angle = (n / nodeCount) * Math.PI * 2;
        const nMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const node = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.032 - i * 0.0035, 0),
          nMat
        );
        node.position.set(Math.cos(angle) * spec.r, Math.sin(angle) * spec.r, 0);
        ring.add(node);
        nodeMats.push(nMat);
      }

      ringsGroup.add(ringContainer);
      orbitalRings.push({
        group: ringContainer,
        mat: rMat,
        nodeMats,
        baseRx: spec.rx,
        baseRy: spec.ry,
        baseRz: spec.rz,
        speedZ: spec.sz,
        speedY: spec.sy,
        wobbleAmp: spec.wAmp,
        wobbleFreq: spec.wFreq,
      });
    }

    // 4. Smooth Branching Electrical Lightning Filaments + Containment Plasma Loops
    const lightningGroup = new THREE.Group();
    root.add(lightningGroup);

    const radialSegments = 14;
    const radialBolts: RadialArcBolt[] = [];
    const primarySpokeCount = 12;

    for (let i = 0; i < primarySpokeCount; i++) {
      const theta = (i / primarySpokeCount) * Math.PI * 2 + (i % 2) * 0.16;
      const phi = ((i % 5) - 2) * 0.24;
      const outerR = 0.63 + (i % 3) * 0.035;
      const posArr = new Float32Array((radialSegments + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
      const mat = new THREE.LineBasicMaterial({
        color: i % 2 === 0 ? 0xf0f9ff : 0x7dd3fc,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      lightningGroup.add(line);
      radialBolts.push({
        line,
        positions: posArr,
        material: mat,
        angleTheta: theta,
        anglePhi: phi,
        outerRadius: outerR,
        phase: i * 1.37,
        isBranch: false,
        parentIndex: i,
      });

      // Dual-layer companion glow arc sharing the same geometry (zero extra vertex update cost)
      if (i % 2 === 0) {
        const haloMat = new THREE.LineBasicMaterial({
          color: 0x0ea5e9,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const haloLine = new THREE.Line(geo, haloMat);
        haloLine.scale.setScalar(1.03);
        lightningGroup.add(haloLine);
      }

      if (i % 2 === 0) {
        const branchPos = new Float32Array((radialSegments + 1) * 3);
        const branchGeo = new THREE.BufferGeometry();
        branchGeo.setAttribute("position", new THREE.BufferAttribute(branchPos, 3));
        const branchMat = new THREE.LineBasicMaterial({
          color: 0xbae6fd,
          transparent: true,
          opacity: 0.7,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const branchLine = new THREE.Line(branchGeo, branchMat);
        lightningGroup.add(branchLine);
        radialBolts.push({
          line: branchLine,
          positions: branchPos,
          material: branchMat,
          angleTheta: theta + 0.34,
          anglePhi: phi - 0.18,
          outerRadius: outerR + 0.06,
          phase: i * 2.11 + 0.7,
          isBranch: true,
          parentIndex: radialBolts.length - 1,
        });
      }
    }

    const containmentArcs: ContainmentArc[] = [];
    const arcSegments = 48;
    const arcConfigs = [
      { r: 0.61, phase: 0.0, tx: 0.18, tz: 0.12 },
      { r: 0.67, phase: 2.3, tx: -0.35, tz: 0.28 },
      { r: 0.73, phase: 4.1, tx: 0.42, tz: -0.24 },
    ];
    for (const cfg of arcConfigs) {
      const posArr = new Float32Array((arcSegments + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.rotation.set(cfg.tx, 0, cfg.tz);
      lightningGroup.add(line);
      containmentArcs.push({
        line,
        positions: posArr,
        material: mat,
        baseRadius: cfg.r,
        phaseOffset: cfg.phase,
      });
    }

    // 4B. Curved Luminous Magnetic Energy Streams
    const streamsGroup = new THREE.Group();
    root.add(streamsGroup);
    const maxEnergyStreams = 6;
    const streamSegments = 40;
    const energyStreams: EnergyStreamItem[] = [];
    for (let i = 0; i < maxEnergyStreams; i++) {
      const posArr = new Float32Array((streamSegments + 1) * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
      const mat = new THREE.LineBasicMaterial({
        color: i % 2 === 0 ? 0xe0f2fe : 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      const tiltX = ((i % 3) - 1) * 0.55 + (i >= 3 ? 0.28 : -0.18);
      const tiltZ = ((i % 2 === 0 ? 1 : -1) * (0.35 + i * 0.14));
      line.rotation.set(tiltX, 0, tiltZ);
      streamsGroup.add(line);
      energyStreams.push({
        line,
        positions: posArr,
        material: mat,
        tiltX,
        tiltZ,
        baseRadius: 0.41 + (i % 3) * 0.085,
        phaseOffset: i * 1.15,
        speedMult: (i % 2 === 0 ? 1 : -1) * (0.85 + i * 0.12),
      });
    }

    // 5. Shockwave Burst Rings
    const shockwaves: ShockwaveRing[] = [];
    for (let i = 0; i < 2; i++) {
      const swMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const swMesh = new THREE.Mesh(
        new THREE.TorusGeometry(0.48, 0.009, 10, 64),
        swMat
      );
      swMesh.rotation.x = Math.PI / 2;
      swMesh.visible = false;
      root.add(swMesh);
      shockwaves.push({
        mesh: swMesh,
        material: swMat,
        progress: i * 0.5,
        active: false,
      });
    }

    const triggerShockwave = () => {
      const slot = shockwaves.find((s) => !s.active) ?? shockwaves[0];
      slot.active = true;
      slot.progress = 0;
      slot.mesh.visible = true;
    };

    // 6. Dual Glowing Soft-Sprite Particle Fields + Velocity-Aligned Particle Trails
    const particlesGroup = new THREE.Group();
    root.add(particlesGroup);

    const maxOrbitalParticles = 160;
    const maxTrailSegments = 6;
    const historyDepth = maxTrailSegments + 1;
    const orbitalPositions = new Float32Array(maxOrbitalParticles * 3);
    const orbitalAngles = new Float32Array(maxOrbitalParticles);
    const orbitalRadii = new Float32Array(maxOrbitalParticles);
    const orbitalElev = new Float32Array(maxOrbitalParticles);
    const trailHistX = new Float32Array(maxOrbitalParticles * historyDepth);
    const trailHistY = new Float32Array(maxOrbitalParticles * historyDepth);
    const trailHistZ = new Float32Array(maxOrbitalParticles * historyDepth);

    for (let i = 0; i < maxOrbitalParticles; i++) {
      const theta = (i / maxOrbitalParticles) * Math.PI * 12;
      const phi = Math.acos(1 - 2 * ((i + 0.5) / maxOrbitalParticles));
      const r = 0.68 + ((i * 29) % 100) / 100 * 0.76;
      orbitalAngles[i] = theta;
      orbitalRadii[i] = Math.sin(phi) * r;
      orbitalElev[i] = Math.cos(phi) * r * 0.82;
      const px = Math.cos(theta) * orbitalRadii[i];
      const py = orbitalElev[i];
      const pz = Math.sin(theta) * orbitalRadii[i];
      orbitalPositions[i * 3] = px;
      orbitalPositions[i * 3 + 1] = py;
      orbitalPositions[i * 3 + 2] = pz;
      for (let h = 0; h < historyDepth; h++) {
        trailHistX[i * historyDepth + h] = px;
        trailHistY[i * historyDepth + h] = py;
        trailHistZ[i * historyDepth + h] = pz;
      }
    }
    const orbitalGeo = new THREE.BufferGeometry();
    orbitalGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(orbitalPositions, 3)
    );
    const orbitalParticleMat = new THREE.PointsMaterial({
      map: particleGlowTex,
      color: 0x7dd3fc,
      size: 0.048,
      transparent: true,
      opacity: 0.84,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      alphaTest: 0.01,
    });
    const orbitalPoints = new THREE.Points(orbitalGeo, orbitalParticleMat);
    particlesGroup.add(orbitalPoints);

    // Pre-allocated Particle Trails (LineSegments)
    const maxTrailVerts = maxOrbitalParticles * maxTrailSegments * 2;
    const trailPositions = new Float32Array(maxTrailVerts * 3);
    const trailColors = new Float32Array(maxTrailVerts * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setAttribute("color", new THREE.BufferAttribute(trailColors, 3));
    const trailMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const orbitalTrails = new THREE.LineSegments(trailGeo, trailMat);
    particlesGroup.add(orbitalTrails);

    const maxAmbientParticles = 110;
    const ambientPositions = new Float32Array(maxAmbientParticles * 3);
    for (let i = 0; i < maxAmbientParticles; i++) {
      const angle = (i / maxAmbientParticles) * Math.PI * 8;
      const r = 0.34 + ((i * 41) % 100) / 100 * 1.15;
      ambientPositions[i * 3] = Math.cos(angle) * r;
      ambientPositions[i * 3 + 1] = -1.2 + ((i * 59) % 100) / 100 * 2.4;
      ambientPositions[i * 3 + 2] = Math.sin(angle) * r;
    }
    const ambientGeo = new THREE.BufferGeometry();
    ambientGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(ambientPositions, 3)
    );
    const ambientParticleMat = new THREE.PointsMaterial({
      map: particleGlowTex,
      color: 0xbae6fd,
      size: 0.038,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      alphaTest: 0.01,
    });
    const ambientPoints = new THREE.Points(ambientGeo, ambientParticleMat);
    particlesGroup.add(ambientPoints);

    // 7. OrbitControls
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minDistance = 1.85;
    controls.maxDistance = 6.8;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI - 0.2;
    controls.target.set(...initPose.target);
    controls.update();
    controls.saveState();

    let isDragging = false;
    let cameraPresetGoalActive = false;
    const cameraGoalPos = new THREE.Vector3(...initPose.pos);
    const cameraGoalTarget = new THREE.Vector3(...initPose.target);
    const onControlStart = () => {
      isDragging = true;
      cameraPresetGoalActive = false;
    };
    const onControlEnd = () => {
      isDragging = false;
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

    const handleResize = () => {
      if (disposed || !container) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      const asp = w / h;
      camera.aspect = asp;
      if (!isDragging && !cameraPresetGoalActive) {
        const pose = getCoreCameraPose(livePropsRef.current.cameraPreset, asp);
        const idealDist = Math.hypot(...pose.pos);
        if (Math.abs(camera.position.length() - idealDist) < 1.35) {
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

    // Pre-allocated animation targets & continuously damped state scalars (zero per-frame heap allocations)
    const clock = new THREE.Clock();
    const currentPrimary = new THREE.Color(0x38bdf8);
    const currentSecondary = new THREE.Color(0xe0f2fe);
    const currentAbyss = new THREE.Color(0x020818);
    const targetPrimary = new THREE.Color(0x38bdf8);
    const targetSecondary = new THREE.Color(0xe0f2fe);
    const targetAbyss = new THREE.Color(0x020818);
    const accentBlend = new THREE.Color(0x818cf8);

    const initParams = getCoreOrbStateParams(livePropsRef.current.activity, 0);
    const frameParams = { ...initParams };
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

    let dampedPulseSpeed = initParams.pulseSpeed;
    let dampedPulseDepth = initParams.pulseDepth;
    let dampedRingSpeed = initParams.ringSpeedMult;
    let dampedArcEnergy = initParams.arcEnergy;
    let dampedArcSpeed = initParams.arcSpeed;
    let dampedShockRate = initParams.shockwaveRate;
    let dampedScaleBias = initParams.scaleBias;
    let dampedRiseSpeed = initParams.particleRiseSpeed;
    let dampedCoreOpacity = initParams.coreOpacity;
    let dampedFresnelPower = initParams.fresnelPower;

    let pulsePhase = 0;
    let ringPhase = 0;
    let arcPhase = 0;
    let streamPhase = 0;
    let trailCursor = 0;

    let smoothAmp = 0;
    let activationLevel = 0.4;
    let currentRotRad = 0;
    let currentZoom = 1;
    let prevActivity: AetherActivityState = livePropsRef.current.activity;
    let shockwaveCooldown = 0;
    let lastResetSignal = livePropsRef.current.resetSignal;
    let lastPreset: HologramCameraPreset = livePropsRef.current.cameraPreset;
    let lastRenderMs = 0;
    let simElapsed = 0;
    const coreChoreo: AutoChoreographyFrame = {
      modeIndex: 0,
      ringSpeedFactor: 1,
      pulseDepthFactor: 1,
      hoverAmplitude: 0.018,
      swayOffsetX: 0,
      swayTiltZ: 0,
      scanSpeedFactor: 1,
      glowBreathFactor: 1,
      hueDriftAmount: 0.12,
    };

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
        speechAmplitude: rawAmp,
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

      if (isSoftwareGl || budget.tier === "low") {
        const now = performance.now();
        if (now - lastRenderMs < 33) {
          scheduleNextFrame();
          return;
        }
        lastRenderMs = now;
      }

      const rawDelta = Math.min(0.05, clock.getDelta());
      const coreSpeedMult =
        holoTheme?.paused || holoTheme?.stopped
          ? 0
          : Math.max(0.25, Math.min(2.5, holoTheme?.animationSpeed ?? 1));
      const coreEnergyMult = Math.max(0.3, Math.min(2.0, holoTheme?.glowIntensity ?? 1));
      const coreDensityMult = Math.max(0.3, Math.min(1.6, holoTheme?.particleDensity ?? 1));
      const delta = rawDelta * coreSpeedMult;
      simElapsed += delta;
      const elapsed = simElapsed;

      ringsGroup.visible = budget.enableOrbitalRings;
      lightningGroup.visible = budget.enableLightning;
      streamsGroup.visible = budget.enableOrbitalRings || budget.enableLightning;
      particlesGroup.visible = budget.enableParticles;
      waveDiscMesh.visible = budget.enableOrbitalRings || budget.enableScanSweep;
      containmentRingGroup.visible = budget.enableOrbitalRings || budget.enableLightning;
      gimbalGroup.visible = budget.enableOrbitalRings;

      const scaledOrbCount = Math.min(
        budget.orbitalParticleCount,
        Math.max(12, Math.round(budget.orbitalParticleCount * Math.min(1, coreDensityMult)))
      );
      const scaledAmbCount = Math.min(
        budget.ambientParticleCount,
        Math.max(10, Math.round(budget.ambientParticleCount * Math.min(1, coreDensityMult)))
      );
      orbitalGeo.setDrawRange(0, scaledOrbCount);
      ambientGeo.setDrawRange(0, scaledAmbCount);
      trailGeo.setDrawRange(
        0,
        scaledOrbCount * budget.particleTrailSegments * 2
      );

      if (curResetSignal !== lastResetSignal) {
        lastResetSignal = curResetSignal;
        const asp = camera.aspect || 1;
        const pose = getCoreCameraPose(curPreset, asp);
        controls.reset();
        camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
        controls.update();
        cameraPresetGoalActive = false;
      } else if (curPreset !== lastPreset) {
        lastPreset = curPreset;
        const asp = camera.aspect || 1;
        const pose = getCoreCameraPose(curPreset, asp);
        cameraGoalPos.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        cameraGoalTarget.set(pose.target[0], pose.target[1], pose.target[2]);
        cameraPresetGoalActive = true;
      }

      if (cameraPresetGoalActive && !isDragging) {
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

      if (act !== prevActivity) {
        if (act === "waking" || act === "success" || act === "speaking") {
          triggerShockwave();
        }
        prevActivity = act;
      }

      const isDormant = act === "sleeping" || act === "offline";
      activationLevel = THREE.MathUtils.damp(
        activationLevel,
        isDormant ? 0.34 : 1.0,
        isDormant ? 2.6 : 4.2,
        delta
      );

      const targetAmp = act === "speaking" ? Math.max(rawAmp, 0.14) : rawAmp;
      smoothAmp = THREE.MathUtils.damp(smoothAmp, targetAmp, 14, delta);

      const params = getCoreOrbStateParams(act, smoothAmp, frameParams);
      const stateDamp = 6.5;
      dampedPulseSpeed = THREE.MathUtils.damp(dampedPulseSpeed, params.pulseSpeed, stateDamp, delta);
      dampedPulseDepth = THREE.MathUtils.damp(dampedPulseDepth, params.pulseDepth, stateDamp, delta);
      dampedRingSpeed = THREE.MathUtils.damp(dampedRingSpeed, params.ringSpeedMult, stateDamp, delta);
      dampedArcEnergy = THREE.MathUtils.damp(dampedArcEnergy, params.arcEnergy, stateDamp, delta);
      dampedArcSpeed = THREE.MathUtils.damp(dampedArcSpeed, params.arcSpeed, stateDamp, delta);
      dampedShockRate = THREE.MathUtils.damp(dampedShockRate, params.shockwaveRate, stateDamp, delta);
      dampedScaleBias = THREE.MathUtils.damp(dampedScaleBias, params.scaleBias, stateDamp, delta);
      dampedRiseSpeed = THREE.MathUtils.damp(dampedRiseSpeed, params.particleRiseSpeed, stateDamp, delta);
      dampedCoreOpacity = THREE.MathUtils.damp(dampedCoreOpacity, params.coreOpacity, stateDamp, delta);
      dampedFresnelPower = THREE.MathUtils.damp(dampedFresnelPower, params.fresnelPower, stateDamp, delta);

      const prefersReducedEarly =
        typeof document !== "undefined" &&
        (document.documentElement.classList.contains("reduced-motion") ||
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      if (!holoTheme?.paused && !holoTheme?.stopped && !prefersReducedEarly) {
        sampleAutoChoreography(
          "core",
          elapsed,
          Math.max(0.25, Math.min(2.5, holoTheme?.animationSpeed ?? 1)),
          coreChoreo
        );
      } else {
        coreChoreo.ringSpeedFactor = 1;
        coreChoreo.pulseDepthFactor = 1;
        coreChoreo.hoverAmplitude = 0.018;
        coreChoreo.swayOffsetX = 0;
        coreChoreo.swayTiltZ = 0;
        coreChoreo.scanSpeedFactor = 1;
        coreChoreo.glowBreathFactor = 1;
        coreChoreo.hueDriftAmount = 0.12;
      }

      // Monotonic phase integration prevents any visual flicker or phase jump on state switches
      pulsePhase += delta * dampedPulseSpeed;
      ringPhase += delta * dampedRingSpeed * coreChoreo.ringSpeedFactor;
      arcPhase += delta * (7.2 + dampedArcSpeed * 1.15);
      streamPhase += delta * (1.8 + dampedRingSpeed * coreChoreo.ringSpeedFactor * 1.35 + smoothAmp * 2.2);

      targetPrimary.setHex(params.primaryHex);
      targetSecondary.setHex(params.secondaryHex);
      targetAbyss.setHex(params.abyssColorHex);
      if (holoTheme) {
        const isDefaultBlue =
          holoTheme.preset === "blue" &&
          !holoTheme.autoCycle &&
          holoTheme.animationStyle !== "rainbow";
        if (!isDefaultBlue) {
          sampleHologramPalette(
            holoTheme,
            elapsed,
            targetPrimary,
            targetSecondary,
            accentBlend,
            targetAbyss
          );
          targetAbyss.multiplyScalar(0.14);
        } else {
          // Gently keep user's configured default glow intensity tint
          sampleHologramPalette(
            holoTheme,
            elapsed,
            accentBlend,
            targetSecondary,
            accentBlend,
            accentBlend
          );
        }
      }
      const colorRate = Math.min(
        1,
        Math.max(0.02, rawDelta * 4.2 * (holoTheme?.colorTransitionSpeed ?? 1))
      );
      currentPrimary.lerp(targetPrimary, colorRate);
      currentSecondary.lerp(targetSecondary, colorRate);
      currentAbyss.lerp(targetAbyss, colorRate);
      accentBlend.copy(currentPrimary).lerp(currentSecondary, 0.42);

      currentRotRad = THREE.MathUtils.damp(
        currentRotRad,
        THREE.MathUtils.degToRad(st.rotYDeg),
        6,
        delta
      );
      currentZoom = THREE.MathUtils.damp(
        currentZoom,
        THREE.MathUtils.clamp(st.zoom, 0.72, 1.85),
        6,
        delta
      );
      root.position.x = THREE.MathUtils.damp(
        root.position.x,
        THREE.MathUtils.clamp(st.offsetX / 240, -0.55, 0.55),
        6,
        delta
      );
      root.position.y = THREE.MathUtils.damp(
        root.position.y,
        THREE.MathUtils.clamp(-st.offsetY / 240, -0.35, 0.35),
        6,
        delta
      );
      root.rotation.y = currentRotRad;
      root.scale.setScalar(currentZoom * (0.8 + activationLevel * 0.2));

      controls.autoRotate = Boolean(
        (orbitFlag || st.orbitAuto) && !st.lockedStay && !isDragging
      );
      controls.autoRotateSpeed = isDormant
        ? 0.2
        : act === "thinking" || act === "working"
        ? 2.0
        : 0.9;
      controls.update();

      // Core plasma, abyssal inner sphere, nucleus, sprite corona, wave disc & dual Fresnel shells
      const prefersReduced =
        typeof document !== "undefined" &&
        (document.documentElement.classList.contains("reduced-motion") ||
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      const motionScale = prefersReduced ? 0.22 : 1;

      // Golden-ratio multi-harmonic breathing avoids repetitive robotic loops
      const harmonicWave =
        Math.sin(pulsePhase) * 0.62 +
        Math.sin(pulsePhase * 1.61803 + 0.85) * 0.26 +
        Math.cos(pulsePhase * 0.61803 + 2.15) * 0.12;
      const breathing =
        dampedScaleBias +
        harmonicWave * dampedPulseDepth * coreChoreo.pulseDepthFactor * motionScale;
      const energyLevel =
        (0.28 + smoothAmp * 0.95 + (act === "thinking" || act === "working" ? 0.55 : 0)) *
        activationLevel;

      abyssCoreMesh.scale.setScalar(breathing * 0.96);
      abyssCoreMesh.rotation.y -= delta * 0.32 * dampedRingSpeed * motionScale;
      abyssCoreMat.uniforms.uTime.value = elapsed * motionScale;
      abyssCoreMat.uniforms.uEnergy.value = energyLevel;
      abyssCoreMat.uniforms.uOpacity.value = (isDormant ? 0.85 : 0.98) * activationLevel;
      abyssCoreMat.uniforms.uAbyssColor.value.copy(currentAbyss);
      abyssCoreMat.uniforms.uVeinColor.value.copy(currentPrimary);

      nucleusMesh.scale.setScalar(
        0.92 + smoothAmp * 0.32 + (Math.sin(pulsePhase * 1.4) * 0.045 + Math.cos(pulsePhase * 2.23) * 0.02) * motionScale
      );
      nucleusMat.color.copy(currentSecondary);
      nucleusMat.opacity = (isDormant ? 0.4 : 0.95) * activationLevel;

      plasmaCoreMesh.scale.setScalar(breathing);
      plasmaCoreMesh.rotation.y += delta * 0.48 * dampedRingSpeed * motionScale;
      plasmaMat.uniforms.uTime.value = elapsed * motionScale;
      plasmaMat.uniforms.uEnergy.value = energyLevel;
      plasmaMat.uniforms.uOpacity.value = dampedCoreOpacity * activationLevel;
      plasmaMat.uniforms.uPrimaryColor.value.copy(currentPrimary);
      plasmaMat.uniforms.uSecondaryColor.value.copy(currentSecondary);
      plasmaMat.uniforms.uAccentColor.value.copy(accentBlend);

      const coronaScale = (1.28 + smoothAmp * 0.3 + harmonicWave * 0.055 * motionScale) * activationLevel;
      coronaSprite.scale.set(coronaScale, coronaScale, 1);
      coronaSpriteMat.color.copy(currentSecondary);
      coronaSpriteMat.opacity = Math.min(
        1,
        (isDormant ? 0.42 : 0.96) * activationLevel * coreChoreo.glowBreathFactor
      );

      godRayPlane.quaternion.copy(camera.quaternion);
      godRayPlane.rotateZ(Math.sin(elapsed * 0.14) * 0.09 * motionScale);
      godRayMat.uniforms.uTime.value = elapsed * motionScale;
      godRayMat.uniforms.uEnergy.value = energyLevel;
      godRayMat.uniforms.uColor.value.copy(currentPrimary);
      godRayMat.uniforms.uCoreWhite.value.copy(currentSecondary);
      godRayMat.uniforms.uOpacity.value =
        (isDormant ? 0.14 : 0.34 + smoothAmp * 0.24) * activationLevel;

      gimbalGroup.rotation.y += delta * 0.22 * dampedRingSpeed * coreChoreo.ringSpeedFactor * motionScale;
      gimbalGroup.rotation.x =
        (Math.sin(elapsed * 0.32) * 0.18 + Math.cos(elapsed * 0.197) * 0.07) * motionScale;
      gimbalGroup.rotation.z = coreChoreo.swayTiltZ * motionScale;
      latticeMesh.rotation.y -= delta * 0.36 * dampedRingSpeed * coreChoreo.ringSpeedFactor * motionScale;
      latticeMesh.rotation.z += delta * 0.18 * dampedRingSpeed * coreChoreo.ringSpeedFactor * motionScale;
      latticeMat.color.copy(currentPrimary);
      latticeMat.opacity = (isDormant ? 0.08 : 0.18 + smoothAmp * 0.18) * activationLevel;
      emitterCoreMat.color.copy(currentSecondary);
      titaniumMat.emissive.copy(currentAbyss).lerp(currentPrimary, 0.22);
      titaniumMat.emissiveIntensity = (isDormant ? 0.12 : 0.34 + smoothAmp * 0.35) * activationLevel;

      innerFresnelShellMesh.scale.setScalar((breathing * 1.03 + smoothAmp * 0.06) * activationLevel);
      innerFresnelShellMesh.rotation.y -= delta * 0.28 * dampedRingSpeed * motionScale;
      innerFresnelMat.uniforms.uTime.value = elapsed * motionScale;
      innerFresnelMat.uniforms.uPower.value = dampedFresnelPower * 1.15;
      innerFresnelMat.uniforms.uColor.value.copy(currentSecondary);
      innerFresnelMat.uniforms.uAccent.value.copy(currentPrimary);
      innerFresnelMat.uniforms.uOpacity.value = (isDormant ? 0.18 : 0.48 + smoothAmp * 0.25) * activationLevel;

      fresnelShellMesh.scale.setScalar((breathing * 1.06 + smoothAmp * 0.09) * activationLevel);
      fresnelMat.uniforms.uTime.value = elapsed * motionScale;
      fresnelMat.uniforms.uPower.value = dampedFresnelPower;
      fresnelMat.uniforms.uColor.value.copy(currentPrimary);
      fresnelMat.uniforms.uAccent.value.copy(accentBlend);
      fresnelMat.uniforms.uOpacity.value = Math.min(
        1,
        (isDormant ? 0.3 : 0.74 + smoothAmp * 0.28) *
          activationLevel *
          coreChoreo.glowBreathFactor
      );

      waveDiscMat.uniforms.uTime.value = elapsed * motionScale;
      waveDiscMat.uniforms.uEnergy.value = energyLevel;
      waveDiscMat.uniforms.uColor.value.copy(currentPrimary);
      waveDiscMat.uniforms.uOpacity.value =
        (isDormant ? 0.1 : 0.36 + smoothAmp * 0.35) * activationLevel;
      waveDiscMesh.rotation.z = ringPhase * 0.24 * motionScale;

      containmentRingGroup.quaternion.copy(camera.quaternion);
      containmentRingGroup.rotateZ(ringPhase * 0.16 * motionScale);
      const ringPulse = 1 + smoothAmp * 0.07 + harmonicWave * 0.016 * motionScale;
      primaryContainmentRing.scale.setScalar(ringPulse);
      innerContainmentRing.scale.setScalar(ringPulse);
      outerHaloRing.scale.setScalar(ringPulse * 1.015);
      primaryContainmentMat.color.copy(currentPrimary);
      primaryContainmentMat.opacity = (isDormant ? 0.35 : 0.94) * activationLevel;
      innerContainmentMat.color.copy(currentSecondary);
      innerContainmentMat.opacity = (isDormant ? 0.24 : 0.82) * activationLevel;
      outerHaloMat.color.copy(accentBlend);
      outerHaloMat.opacity = (isDormant ? 0.14 : 0.46) * activationLevel;

      customCoreGroup.rotation.y += delta * 0.4 * dampedRingSpeed * coreChoreo.ringSpeedFactor * motionScale;
      coreLight.color.copy(currentPrimary);
      coreLight.intensity =
        (isDormant ? 1.25 : 3.4 + smoothAmp * 2.6 + harmonicWave * 0.28 * motionScale) *
        activationLevel *
        coreEnergyMult *
        coreChoreo.glowBreathFactor;

      // Multi-layered gyroscopic orbital rings with organic golden-ratio precession
      if (budget.enableOrbitalRings) {
        for (let i = 0; i < orbitalRings.length; i++) {
          const item = orbitalRings[i];
          const phiOffset = i * 1.61803;
          item.group.rotation.z +=
            delta * item.speedZ * dampedRingSpeed * coreChoreo.ringSpeedFactor * motionScale;
          item.group.rotation.y =
            item.baseRy +
            ringPhase * item.speedY * 0.35 * motionScale +
            Math.sin(elapsed * item.wobbleFreq + phiOffset) * item.wobbleAmp * motionScale;
          item.group.rotation.x =
            item.baseRx +
            (Math.cos(elapsed * item.wobbleFreq * 0.8 + phiOffset * 1.2) * 0.72 +
              Math.sin(elapsed * item.wobbleFreq * 0.43 + phiOffset) * 0.28) *
              item.wobbleAmp *
              motionScale;

          item.mat.color.copy(i === 0 ? currentSecondary : currentPrimary);
          item.mat.opacity =
            (isDormant ? 0.28 : Math.max(0.24, 0.84 - i * 0.11)) * activationLevel;
          for (let n = 0; n < item.nodeMats.length; n++) {
            item.nodeMats[n].color.copy(currentSecondary);
            item.nodeMats[n].opacity = (isDormant ? 0.35 : 0.95) * activationLevel;
          }
        }
      }

      // Curved luminous magnetic energy streams
      if (streamsGroup.visible) {
        for (let sIdx = 0; sIdx < energyStreams.length; sIdx++) {
          const stream = energyStreams[sIdx];
          const isVisible = sIdx < budget.energyStreamCount;
          stream.line.visible = isVisible;
          if (!isVisible) continue;
          const arr = stream.positions;
          for (let p = 0; p <= streamSegments; p++) {
            const u = p / streamSegments;
            const theta = u * Math.PI * 2;
            const envelope = 1 + 0.12 * Math.sin(theta * 3 + streamPhase * stream.speedMult + stream.phaseOffset);
            const r = stream.baseRadius * envelope * (1 + smoothAmp * 0.1);
            const yWave = Math.sin(theta * 2 - streamPhase * 1.15 + stream.phaseOffset) * (0.14 + smoothAmp * 0.08);
            arr[p * 3] = Math.cos(theta) * r;
            arr[p * 3 + 1] = yWave;
            arr[p * 3 + 2] = Math.sin(theta) * r;
          }
          const attr = stream.line.geometry.getAttribute("position") as THREE.BufferAttribute;
          attr.needsUpdate = true;
          stream.line.rotation.y += delta * 0.42 * stream.speedMult * dampedRingSpeed;
          stream.material.color.copy(sIdx % 2 === 0 ? currentSecondary : currentPrimary);
          stream.material.opacity = (isDormant ? 0.14 : 0.48 + smoothAmp * 0.35) * activationLevel;
        }
      }

      // Smooth fluid branching electrical lightning filaments + containment loops
      if (budget.enableLightning) {
        const boltJitter = (0.036 + dampedArcEnergy * 1.38 + smoothAmp * 0.042) * activationLevel;

        for (let b = 0; b < radialBolts.length; b++) {
          const bolt = radialBolts[b];
          const arr = bolt.positions;
          const dir = b % 2 === 0 ? 1 : -1;
          const cosT = Math.cos(bolt.angleTheta + ringPhase * 0.22 * dir);
          const sinT = Math.sin(bolt.angleTheta + ringPhase * 0.22 * dir);
          const cosP = Math.cos(bolt.anglePhi + Math.sin(elapsed * 0.9 + bolt.phase) * 0.06);
          const sinP = Math.sin(bolt.anglePhi + Math.sin(elapsed * 0.9 + bolt.phase) * 0.06);

          const startR = bolt.isBranch ? 0.31 : 0.14;
          const endR = bolt.outerRadius * (1 + smoothAmp * 0.11);

          for (let s = 0; s <= radialSegments; s++) {
            const t = s / radialSegments;
            const r = startR + (endR - startR) * t;
            const env = Math.sin(t * Math.PI);
            const w1 = Math.sin(t * 14.0 - arcPhase + bolt.phase);
            const w2 = Math.cos(t * 23.0 + arcPhase * 1.37 - bolt.phase * 1.3);
            const disp = env * (w1 * 0.62 + w2 * 0.38) * boltJitter;
            const dispZ = env * Math.sin(t * 17.0 + arcPhase * 1.15 + bolt.phase) * boltJitter * 0.82;

            const bx = cosT * cosP * r;
            const by = sinT * cosP * r;
            const bz = sinP * r;

            arr[s * 3] = bx + (-sinT * disp);
            arr[s * 3 + 1] = by + (cosT * disp);
            arr[s * 3 + 2] = bz + dispZ;
          }
          const attr = bolt.line.geometry.getAttribute("position") as THREE.BufferAttribute;
          attr.needsUpdate = true;
          bolt.material.color.copy(bolt.isBranch ? currentPrimary : currentSecondary);
          const shimmer = 0.78 + 0.22 * Math.sin(elapsed * 6.5 + bolt.phase);
          bolt.material.opacity =
            (isDormant ? 0.22 : Math.min(0.98, (bolt.isBranch ? 0.64 : 0.9) + smoothAmp * 0.24) * shimmer) *
            activationLevel;
        }

        for (let a = 0; a < containmentArcs.length; a++) {
          const arc = containmentArcs[a];
          const arr = arc.positions;
          for (let s = 0; s <= arcSegments; s++) {
            const theta = (s / arcSegments) * Math.PI * 2;
            const wave =
              Math.sin(theta * 7 + arcPhase * 0.45 + arc.phaseOffset) *
                dampedArcEnergy * 1.05 +
              Math.cos(theta * 13 - arcPhase * 0.6) *
                dampedArcEnergy *
                0.52;
            const r = arc.baseRadius * (1 + smoothAmp * 0.1) + wave;
            arr[s * 3] = Math.cos(theta) * r;
            arr[s * 3 + 1] = Math.sin(theta * 5 + arcPhase * 0.45) * dampedArcEnergy;
            arr[s * 3 + 2] = Math.sin(theta) * r;
          }
          const attr = arc.line.geometry.getAttribute("position") as THREE.BufferAttribute;
          attr.needsUpdate = true;
          arc.line.rotation.y += delta * (0.7 + a * 0.35) * (a % 2 === 0 ? 1 : -1) * dampedRingSpeed;
          arc.material.color.copy(currentSecondary);
          arc.material.opacity = (isDormant ? 0.14 : 0.56 + smoothAmp * 0.35) * activationLevel;
        }
      }

      // Periodic Shockwaves
      shockwaveCooldown -= delta * dampedShockRate;
      if (shockwaveCooldown <= 0 && dampedShockRate > 0.35) {
        triggerShockwave();
        shockwaveCooldown = 1.25;
      }
      for (const sw of shockwaves) {
        if (!sw.active) continue;
        sw.progress += delta * 0.95;
        if (sw.progress >= 1) {
          sw.active = false;
          sw.mesh.visible = false;
        } else {
          const scale = 0.8 + sw.progress * 2.4;
          sw.mesh.scale.setScalar(scale);
          sw.material.color.copy(currentSecondary);
          sw.material.opacity = (1 - sw.progress) * 0.55 * activationLevel;
        }
      }

      // Flowing Orbital + Ascending Soft-Sprite Energy Particles + Velocity-Aligned Trails
      if (budget.enableParticles) {
        const orbAttr = orbitalGeo.getAttribute("position") as THREE.BufferAttribute;
        const trailPosAttr = trailGeo.getAttribute("position") as THREE.BufferAttribute;
        const trailColAttr = trailGeo.getAttribute("color") as THREE.BufferAttribute;
        const orbSpeed = delta * (0.38 + smoothAmp * 0.55) * dampedRingSpeed;
        const trailSegs = budget.particleTrailSegments;
        trailCursor = (trailCursor + 1) % historyDepth;

        for (let i = 0; i < budget.orbitalParticleCount; i++) {
          const a = orbitalAngles[i] + orbSpeed * (i % 2 === 0 ? 1 : -0.72);
          orbitalAngles[i] = a;
          const r = orbitalRadii[i] * (1 + Math.sin(elapsed * 1.4 + i) * 0.04);
          const px = Math.cos(a) * r;
          const py = orbitalElev[i] + Math.sin(elapsed * 1.7 + i * 0.4) * 0.04;
          const pz = Math.sin(a) * r;
          orbitalPositions[i * 3] = px;
          orbitalPositions[i * 3 + 1] = py;
          orbitalPositions[i * 3 + 2] = pz;

          const baseHist = i * historyDepth;
          trailHistX[baseHist + trailCursor] = px;
          trailHistY[baseHist + trailCursor] = py;
          trailHistZ[baseHist + trailCursor] = pz;

          for (let seg = 0; seg < trailSegs; seg++) {
            const hA = (trailCursor - seg + historyDepth) % historyDepth;
            const hB = (trailCursor - seg - 1 + historyDepth) % historyDepth;
            const vIdx = (i * trailSegs + seg) * 6;
            trailPositions[vIdx] = trailHistX[baseHist + hA];
            trailPositions[vIdx + 1] = trailHistY[baseHist + hA];
            trailPositions[vIdx + 2] = trailHistZ[baseHist + hA];
            trailPositions[vIdx + 3] = trailHistX[baseHist + hB];
            trailPositions[vIdx + 4] = trailHistY[baseHist + hB];
            trailPositions[vIdx + 5] = trailHistZ[baseHist + hB];

            const fadeA = 1 - seg / trailSegs;
            const fadeB = 1 - (seg + 1) / trailSegs;
            trailColors[vIdx] = currentSecondary.r * fadeA;
            trailColors[vIdx + 1] = currentSecondary.g * fadeA;
            trailColors[vIdx + 2] = currentSecondary.b * fadeA;
            trailColors[vIdx + 3] = currentPrimary.r * fadeB * 0.55;
            trailColors[vIdx + 4] = currentPrimary.g * fadeB * 0.55;
            trailColors[vIdx + 5] = currentPrimary.b * fadeB * 0.55;
          }
        }
        orbAttr.needsUpdate = true;
        trailPosAttr.needsUpdate = true;
        trailColAttr.needsUpdate = true;
        const orbTilt = Math.sin(elapsed * 0.35) * 0.16;
        orbitalPoints.rotation.x = orbTilt;
        orbitalTrails.rotation.x = orbTilt;
        trailMat.opacity = (isDormant ? 0.15 : 0.65 + smoothAmp * 0.25) * activationLevel;
        orbitalParticleMat.color.copy(currentPrimary);
        orbitalParticleMat.opacity = (isDormant ? 0.26 : 0.84) * activationLevel;

        const ambAttr = ambientGeo.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < budget.ambientParticleCount; i++) {
          let y = ambientPositions[i * 3 + 1] + delta * dampedRiseSpeed;
          if (y > 1.25) y = -1.25;
          ambientPositions[i * 3 + 1] = y;
        }
        ambAttr.needsUpdate = true;
        ambientPoints.rotation.y -= delta * 0.14;
        ambientParticleMat.color.copy(currentSecondary);
        ambientParticleMat.opacity = (isDormant ? 0.2 : 0.62) * activationLevel;
      }

      renderer.render(scene, camera);
      scheduleNextFrame();
    };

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
      disposeObjectTree(root);
      glowTex.dispose();
      particleGlowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [customCoreVisual]);

  return (
    <div className="relative h-full w-full select-none overflow-hidden">
      <div
        ref={mountRef}
        data-testid="aether-core-orb-3d"
        data-aether-state={activity}
        data-quality={resolvedTier}
        data-model-type={modelTypeAttr}
        data-camera-preset={cameraPreset}
        className="h-full w-full cursor-grab active:cursor-grabbing"
        style={{ touchAction: "none" }}
      />
      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#02040a]/95 text-xs text-sky-200">
          Restoring AETHER 3D Core...
        </div>
      )}
    </div>
  );
};
