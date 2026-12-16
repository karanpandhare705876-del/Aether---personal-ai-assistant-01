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

interface AetherCoreOrb3DProps {
  activity: AetherActivityState;
  speechAmplitude: number;
  aerisState: AerisSpatialState;
  autoOrbit: boolean;
  cameraPreset?: HologramCameraPreset;
  resetSignal?: number;
  customCoreVisual?: StoredCoreVisual | null;
  animationSettings?: AnimationSettingsState;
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

function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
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
  });
  livePropsRef.current = {
    activity,
    speechAmplitude,
    aerisState,
    autoOrbit,
    cameraPreset,
    resetSignal,
    animationSettings,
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
      renderer.toneMappingExposure = 1.24;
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

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.1);
    keyLight.position.set(2.8, 3.0, 3.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 1.3);
    fillLight.position.set(-2.8, 1.0, 2.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xa78bfa, 1.15);
    rimLight.position.set(0.2, -2.2, -2.8);
    scene.add(rimLight);

    const coreLight = new THREE.PointLight(0x38bdf8, 3.2, 8.5);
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
    coronaSprite.scale.set(1.18, 1.18, 1);
    root.add(coronaSprite);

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

    const plasmaMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.45 },
        uOpacity: { value: 0.98 },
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
          vec3 displaced = position + normal * ((pulse * 0.72 + harmonic * 0.28) * (0.015 + uEnergy * 0.032));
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
          float plasmaBand = smoothstep(-1.1, 1.7, swirlA + swirlB * 0.55 + uEnergy * 0.7);
          float centerHot = pow(abs(vNormal.z), 1.4);
          float rim = pow(1.0 - abs(vNormal.z), 2.15);
          vec3 baseCol = mix(uPrimaryColor * 0.86, uAccentColor * 1.15, smoothstep(-0.6, 0.8, swirlB) * 0.35);
          vec3 col = mix(baseCol, uSecondaryColor * 1.38, clamp(centerHot * 0.76 + plasmaBand * 0.44, 0.0, 1.0));
          col += mix(uSecondaryColor, uAccentColor, 0.25) * rim * (0.5 + uEnergy * 0.55);
          gl_FragColor = vec4(col, uOpacity);
        }
      `,
    });
    const plasmaCoreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 40, 40),
      plasmaMat
    );
    root.add(plasmaCoreMesh);

    // 2. Outer Volumetric Fresnel Plasma Shell + Radial Energy Wave Disc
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
      nucleusMesh.visible = true;
      coronaSprite.visible = true;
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

    // 6. Dual Glowing Soft-Sprite Particle Fields (Flowing Orbital + Ascending Ambient)
    const particlesGroup = new THREE.Group();
    root.add(particlesGroup);

    const maxOrbitalParticles = 160;
    const orbitalPositions = new Float32Array(maxOrbitalParticles * 3);
    const orbitalAngles = new Float32Array(maxOrbitalParticles);
    const orbitalRadii = new Float32Array(maxOrbitalParticles);
    const orbitalElev = new Float32Array(maxOrbitalParticles);
    for (let i = 0; i < maxOrbitalParticles; i++) {
      const theta = (i / maxOrbitalParticles) * Math.PI * 12;
      const phi = Math.acos(1 - 2 * ((i + 0.5) / maxOrbitalParticles));
      const r = 0.68 + ((i * 29) % 100) / 100 * 0.76;
      orbitalAngles[i] = theta;
      orbitalRadii[i] = Math.sin(phi) * r;
      orbitalElev[i] = Math.cos(phi) * r * 0.82;
      orbitalPositions[i * 3] = Math.cos(theta) * orbitalRadii[i];
      orbitalPositions[i * 3 + 1] = orbitalElev[i];
      orbitalPositions[i * 3 + 2] = Math.sin(theta) * orbitalRadii[i];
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
    controls.enableDamping = true;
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
    let cameraPresetGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    const onControlStart = () => {
      isDragging = true;
      cameraPresetGoal = null;
    };
    const onControlEnd = () => {
      isDragging = false;
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("end", onControlEnd);

    const handleResize = () => {
      if (disposed || !container) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      const asp = w / h;
      camera.aspect = asp;
      if (!isDragging && !cameraPresetGoal) {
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

    // Pre-allocated animation targets (zero per-frame heap allocations)
    const clock = new THREE.Clock();
    const currentPrimary = new THREE.Color(0x38bdf8);
    const currentSecondary = new THREE.Color(0xe0f2fe);
    const targetPrimary = new THREE.Color(0x38bdf8);
    const targetSecondary = new THREE.Color(0xe0f2fe);
    const accentBlend = new THREE.Color(0x818cf8);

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
      } = livePropsRef.current;

      const budget = resolveAnimationBudget(
        animCfg,
        (container?.clientWidth ?? 640) < 640,
        isSoftwareGl
      );

      if (isSoftwareGl || budget.tier === "low") {
        const now = performance.now();
        if (now - lastRenderMs < 33) {
          scheduleNextFrame();
          return;
        }
        lastRenderMs = now;
      }

      const delta = Math.min(0.05, clock.getDelta());
      simElapsed += delta;
      const elapsed = simElapsed;

      ringsGroup.visible = budget.enableOrbitalRings;
      lightningGroup.visible = budget.enableLightning;
      particlesGroup.visible = budget.enableParticles;
      waveDiscMesh.visible = budget.enableOrbitalRings || budget.enableScanSweep;
      containmentRingGroup.visible = budget.enableOrbitalRings || budget.enableLightning;

      orbitalGeo.setDrawRange(0, budget.orbitalParticleCount);
      ambientGeo.setDrawRange(0, budget.ambientParticleCount);

      if (curResetSignal !== lastResetSignal) {
        lastResetSignal = curResetSignal;
        const asp = camera.aspect || 1;
        const pose = getCoreCameraPose(curPreset, asp);
        controls.reset();
        camera.position.set(...pose.pos);
        controls.target.set(...pose.target);
        controls.update();
        cameraPresetGoal = null;
      } else if (curPreset !== lastPreset) {
        lastPreset = curPreset;
        const asp = camera.aspect || 1;
        const pose = getCoreCameraPose(curPreset, asp);
        cameraPresetGoal = {
          pos: new THREE.Vector3(...pose.pos),
          target: new THREE.Vector3(...pose.target),
        };
      }

      if (cameraPresetGoal && !isDragging) {
        camera.position.lerp(cameraPresetGoal.pos, Math.min(1, delta * 6.5));
        controls.target.lerp(cameraPresetGoal.target, Math.min(1, delta * 6.5));
        if (
          camera.position.distanceTo(cameraPresetGoal.pos) < 0.03 &&
          controls.target.distanceTo(cameraPresetGoal.target) < 0.02
        ) {
          cameraPresetGoal = null;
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

      const targetAmp = act === "speaking" ? Math.max(rawAmp, 0.16) : rawAmp;
      smoothAmp = THREE.MathUtils.damp(smoothAmp, targetAmp, 14, delta);

      const params = getCoreOrbStateParams(act, smoothAmp);
      targetPrimary.setHex(params.primaryHex);
      targetSecondary.setHex(params.secondaryHex);
      currentPrimary.lerp(targetPrimary, Math.min(1, delta * 6));
      currentSecondary.lerp(targetSecondary, Math.min(1, delta * 6));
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

      // Core plasma, nucleus, sprite corona, wave disc & Fresnel shell
      const breathing =
        params.scaleBias +
        Math.sin(elapsed * params.pulseSpeed) * params.pulseDepth;
      const energyLevel =
        (0.28 + smoothAmp * 0.95 + (act === "thinking" || act === "working" ? 0.55 : 0)) *
        activationLevel;

      nucleusMesh.scale.setScalar(0.92 + smoothAmp * 0.32 + Math.sin(elapsed * 4.2) * 0.06);
      nucleusMat.color.copy(currentSecondary);
      nucleusMat.opacity = (isDormant ? 0.4 : 0.94) * activationLevel;

      plasmaCoreMesh.scale.setScalar(breathing);
      plasmaCoreMesh.rotation.y += delta * 0.48 * params.ringSpeedMult;
      plasmaMat.uniforms.uTime.value = elapsed;
      plasmaMat.uniforms.uEnergy.value = energyLevel;
      plasmaMat.uniforms.uOpacity.value = params.coreOpacity * activationLevel;
      plasmaMat.uniforms.uPrimaryColor.value.copy(currentPrimary);
      plasmaMat.uniforms.uSecondaryColor.value.copy(currentSecondary);
      plasmaMat.uniforms.uAccentColor.value.copy(accentBlend);

      const coronaScale = (1.1 + smoothAmp * 0.28 + Math.sin(elapsed * 2.8) * 0.05) * activationLevel;
      coronaSprite.scale.set(coronaScale, coronaScale, 1);
      coronaSpriteMat.color.copy(currentSecondary);
      coronaSpriteMat.opacity = (isDormant ? 0.42 : 0.94) * activationLevel;

      fresnelShellMesh.scale.setScalar((breathing * 1.06 + smoothAmp * 0.09) * activationLevel);
      fresnelMat.uniforms.uTime.value = elapsed;
      fresnelMat.uniforms.uPower.value = params.fresnelPower;
      fresnelMat.uniforms.uColor.value.copy(currentPrimary);
      fresnelMat.uniforms.uAccent.value.copy(accentBlend);
      fresnelMat.uniforms.uOpacity.value =
        (isDormant ? 0.3 : 0.74 + smoothAmp * 0.28) * activationLevel;

      waveDiscMat.uniforms.uTime.value = elapsed;
      waveDiscMat.uniforms.uEnergy.value = energyLevel;
      waveDiscMat.uniforms.uColor.value.copy(currentPrimary);
      waveDiscMat.uniforms.uOpacity.value =
        (isDormant ? 0.1 : 0.36 + smoothAmp * 0.35) * activationLevel;
      waveDiscMesh.rotation.z = elapsed * 0.24 * params.ringSpeedMult;

      containmentRingGroup.quaternion.copy(camera.quaternion);
      containmentRingGroup.rotateZ(elapsed * 0.16 * params.ringSpeedMult);
      const ringPulse = 1 + smoothAmp * 0.07 + Math.sin(elapsed * 2.4) * 0.015;
      primaryContainmentRing.scale.setScalar(ringPulse);
      innerContainmentRing.scale.setScalar(ringPulse);
      outerHaloRing.scale.setScalar(ringPulse * 1.015);
      primaryContainmentMat.color.copy(currentPrimary);
      primaryContainmentMat.opacity = (isDormant ? 0.35 : 0.94) * activationLevel;
      innerContainmentMat.color.copy(currentSecondary);
      innerContainmentMat.opacity = (isDormant ? 0.24 : 0.82) * activationLevel;
      outerHaloMat.color.copy(accentBlend);
      outerHaloMat.opacity = (isDormant ? 0.14 : 0.46) * activationLevel;

      customCoreGroup.rotation.y += delta * 0.4 * params.ringSpeedMult;
      coreLight.color.copy(currentPrimary);
      coreLight.intensity = (isDormant ? 1.1 : 2.9 + smoothAmp * 2.4) * activationLevel;

      // Multi-layered gyroscopic orbital rings with harmonic precession
      if (budget.enableOrbitalRings) {
        for (let i = 0; i < orbitalRings.length; i++) {
          const item = orbitalRings[i];
          item.group.rotation.z += delta * item.speedZ * params.ringSpeedMult;
          item.group.rotation.y =
            item.baseRy +
            elapsed * item.speedY * params.ringSpeedMult * 0.35 +
            Math.sin(elapsed * item.wobbleFreq + i) * item.wobbleAmp;
          item.group.rotation.x =
            item.baseRx + Math.cos(elapsed * item.wobbleFreq * 0.8 + i * 1.2) * item.wobbleAmp * 0.7;

          item.mat.color.copy(i === 0 ? currentSecondary : currentPrimary);
          item.mat.opacity =
            (isDormant ? 0.28 : Math.max(0.24, 0.84 - i * 0.11)) * activationLevel;
          for (let n = 0; n < item.nodeMats.length; n++) {
            item.nodeMats[n].color.copy(currentSecondary);
            item.nodeMats[n].opacity = (isDormant ? 0.35 : 0.95) * activationLevel;
          }
        }
      }

      // Smooth fluid branching electrical lightning filaments + containment loops
      if (budget.enableLightning) {
        const boltJitter = (0.036 + params.arcEnergy * 1.38 + smoothAmp * 0.042) * activationLevel;
        const arcPhase = elapsed * (7.5 + params.arcSpeed * 1.15);

        for (let b = 0; b < radialBolts.length; b++) {
          const bolt = radialBolts[b];
          const arr = bolt.positions;
          const dir = b % 2 === 0 ? 1 : -1;
          const cosT = Math.cos(bolt.angleTheta + elapsed * 0.22 * dir);
          const sinT = Math.sin(bolt.angleTheta + elapsed * 0.22 * dir);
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
              Math.sin(theta * 7 + elapsed * params.arcSpeed + arc.phaseOffset) *
                params.arcEnergy * 1.05 +
              Math.cos(theta * 13 - elapsed * params.arcSpeed * 1.35) *
                params.arcEnergy *
                0.52;
            const r = arc.baseRadius * (1 + smoothAmp * 0.1) + wave;
            arr[s * 3] = Math.cos(theta) * r;
            arr[s * 3 + 1] = Math.sin(theta * 5 + elapsed * params.arcSpeed) * params.arcEnergy;
            arr[s * 3 + 2] = Math.sin(theta) * r;
          }
          const attr = arc.line.geometry.getAttribute("position") as THREE.BufferAttribute;
          attr.needsUpdate = true;
          arc.line.rotation.y += delta * (0.7 + a * 0.35) * (a % 2 === 0 ? 1 : -1) * params.ringSpeedMult;
          arc.material.color.copy(currentSecondary);
          arc.material.opacity = (isDormant ? 0.14 : 0.56 + smoothAmp * 0.35) * activationLevel;
        }
      }

      // Periodic Shockwaves
      shockwaveCooldown -= delta * params.shockwaveRate;
      if (shockwaveCooldown <= 0 && params.shockwaveRate > 0.35) {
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

      // Flowing Orbital + Ascending Soft-Sprite Energy Particles
      if (budget.enableParticles) {
        const orbAttr = orbitalGeo.getAttribute("position") as THREE.BufferAttribute;
        const orbSpeed = delta * (0.38 + smoothAmp * 0.55) * params.ringSpeedMult;
        for (let i = 0; i < budget.orbitalParticleCount; i++) {
          const a = orbitalAngles[i] + orbSpeed * (i % 2 === 0 ? 1 : -0.72);
          orbitalAngles[i] = a;
          const r = orbitalRadii[i] * (1 + Math.sin(elapsed * 1.4 + i) * 0.04);
          orbitalPositions[i * 3] = Math.cos(a) * r;
          orbitalPositions[i * 3 + 1] = orbitalElev[i] + Math.sin(elapsed * 1.7 + i * 0.4) * 0.04;
          orbitalPositions[i * 3 + 2] = Math.sin(a) * r;
        }
        orbAttr.needsUpdate = true;
        orbitalPoints.rotation.x = Math.sin(elapsed * 0.35) * 0.16;
        orbitalParticleMat.color.copy(currentPrimary);
        orbitalParticleMat.opacity = (isDormant ? 0.26 : 0.84) * activationLevel;

        const ambAttr = ambientGeo.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < budget.ambientParticleCount; i++) {
          let y = ambientPositions[i * 3 + 1] + delta * params.particleRiseSpeed;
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
