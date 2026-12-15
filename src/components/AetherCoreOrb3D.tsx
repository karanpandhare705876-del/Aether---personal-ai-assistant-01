import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  AetherActivityState,
  AnimationSettingsState,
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
  resetSignal?: number;
  customCoreVisual?: StoredCoreVisual | null;
  animationSettings?: AnimationSettingsState;
  onModelStatusChange?: (status: {
    loadedType: "procedural" | "vrm" | "glb" | "image";
    modelName: string;
    error?: string;
  }) => void;
}

interface LightningTendril {
  line: THREE.Line;
  positions: Float32Array;
  material: THREE.LineBasicMaterial;
  baseRadius: number;
  phaseOffset: number;
  tiltX: number;
  tiltZ: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  progress: number;
  active: boolean;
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

export const AetherCoreOrb3D: React.FC<AetherCoreOrb3DProps> = ({
  activity,
  speechAmplitude,
  aerisState,
  autoOrbit,
  resetSignal = 0,
  customCoreVisual = null,
  animationSettings = DEFAULT_ANIMATION_SETTINGS,
  onModelStatusChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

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
    resetSignal,
    animationSettings,
  });
  livePropsRef.current = {
    activity,
    speechAmplitude,
    aerisState,
    autoOrbit,
    resetSignal,
    animationSettings,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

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
    const baseCamZ = initAspect < 1 ? Math.min(5.1, 3.6 + (1 - initAspect) * 2.4) : 3.55;
    const camera = new THREE.PerspectiveCamera(42, initAspect, 0.1, 45);
    camera.position.set(0, 0.1, baseCamZ);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.9);
    keyLight.position.set(2.8, 3.0, 3.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    fillLight.position.set(-2.8, 1.0, 2.2);
    scene.add(fillLight);

    const coreLight = new THREE.PointLight(0x38bdf8, 2.8, 7.0);
    coreLight.position.set(0, 0, 0);
    scene.add(coreLight);

    const root = new THREE.Group();
    scene.add(root);

    // 1. Custom GLSL Plasma Core Sphere
    const plasmaMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 0.4 },
        uOpacity: { value: 0.94 },
        uPrimaryColor: { value: new THREE.Color(0x38bdf8) },
        uSecondaryColor: { value: new THREE.Color(0xbae6fd) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        uniform float uTime;
        uniform float uEnergy;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          float pulse = sin(position.x * 5.0 + uTime * 2.4)
                      * cos(position.y * 5.0 - uTime * 2.0)
                      * sin(position.z * 5.0 + uTime * 1.7);
          vec3 displaced = position + normal * (pulse * (0.015 + uEnergy * 0.032));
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
        void main() {
          float swirl = sin(vPos.y * 8.0 + uTime * 3.1)
                      + cos(vPos.x * 7.5 - uTime * 2.4)
                      + sin(vPos.z * 9.0 + uTime * 2.9);
          float plasmaBand = smoothstep(-1.2, 1.8, swirl + uEnergy * 0.65);
          float rim = pow(1.0 - abs(vNormal.z), 2.1);
          vec3 col = mix(uPrimaryColor * 0.72, uSecondaryColor * 1.25, plasmaBand * 0.65 + rim * 0.5);
          col += uSecondaryColor * rim * (0.4 + uEnergy * 0.45);
          gl_FragColor = vec4(col, uOpacity);
        }
      `,
    });
    const plasmaCoreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 40, 40),
      plasmaMat
    );
    root.add(plasmaCoreMesh);

    // 2. Outer Fresnel Containment Shell
    const fresnelMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 2.4 },
        uColor: { value: new THREE.Color(0x38bdf8) },
        uOpacity: { value: 0.72 },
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
        uniform float uOpacity;
        void main() {
          float fresnel = pow(1.0 - clamp(abs(vViewNormal.z), 0.0, 1.0), uPower);
          float scan = 0.85 + 0.15 * sin(vLocalPos.y * 24.0 - uTime * 4.5);
          gl_FragColor = vec4(uColor * scan, fresnel * uOpacity);
        }
      `,
    });
    const fresnelShellMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 36, 36),
      fresnelMat
    );
    root.add(fresnelShellMesh);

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
      fresnelShellMesh.visible = true;

      if (!coreData) {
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
          onModelStatusChange?.({
            loadedType: "glb",
            modelName: coreData.name,
          });
        }
      } catch {
        plasmaCoreMesh.visible = true;
        onModelStatusChange?.({
          loadedType: "procedural",
          modelName: "AETHER Core",
        });
      }
    };

    void loadCustomCore(customCoreVisual);

    // 3. Multi-Axis Orbital Energy Rings + Orbiting Nodes
    const ringsGroup = new THREE.Group();
    root.add(ringsGroup);
    const orbitalRings: THREE.Mesh[] = [];
    const orbitalRingMats: THREE.MeshBasicMaterial[] = [];
    const ringNodes: THREE.Mesh[] = [];
    const ringSpecs = [
      { r: 0.72, tube: 0.011, rx: 0.42, ry: 0.18, rz: 0.0, opacity: 0.88 },
      { r: 0.90, tube: 0.010, rx: -0.68, ry: 0.55, rz: 0.2, opacity: 0.76 },
      { r: 1.08, tube: 0.0085, rx: 1.02, ry: -0.42, rz: -0.3, opacity: 0.64 },
      { r: 1.26, tube: 0.007, rx: 1.48, ry: 0.24, rz: 0.4, opacity: 0.46 },
    ];
    for (let i = 0; i < ringSpecs.length; i++) {
      const spec = ringSpecs[i];
      const rMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xe0f2fe : 0x38bdf8,
        transparent: true,
        opacity: spec.opacity,
      });
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(spec.r, spec.tube, 12, 84),
        rMat
      );
      ring.rotation.set(spec.rx, spec.ry, spec.rz);

      const node = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.032 - i * 0.004, 0),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      node.position.set(spec.r, 0, 0);
      ring.add(node);

      ringsGroup.add(ring);
      orbitalRings.push(ring);
      orbitalRingMats.push(rMat);
      ringNodes.push(node);
    }

    // 4. Electrical Lightning / Tendril Loops
    const lightningGroup = new THREE.Group();
    root.add(lightningGroup);
    const tendrils: LightningTendril[] = [];
    const arcSegments = 44;
    const tendrilConfigs = [
      { r: 0.55, phase: 0.0, tx: 0.5, tz: 0.35 },
      { r: 0.63, phase: 1.7, tx: -0.7, tz: 0.85 },
      { r: 0.70, phase: 3.4, tx: 0.95, tz: -0.6 },
      { r: 0.78, phase: 5.1, tx: -0.35, tz: -0.95 },
    ];
    for (const cfg of tendrilConfigs) {
      const posArr = new Float32Array((arcSegments + 1) * 3);
      for (let s = 0; s <= arcSegments; s++) {
        const a = (s / arcSegments) * Math.PI * 2;
        posArr[s * 3] = Math.cos(a) * cfg.r;
        posArr[s * 3 + 1] = 0;
        posArr[s * 3 + 2] = Math.sin(a) * cfg.r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.rotation.set(cfg.tx, 0, cfg.tz);
      lightningGroup.add(line);
      tendrils.push({
        line,
        positions: posArr,
        material: mat,
        baseRadius: cfg.r,
        phaseOffset: cfg.phase,
        tiltX: cfg.tx,
        tiltZ: cfg.tz,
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
        new THREE.TorusGeometry(0.45, 0.009, 10, 64),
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

    // 6. Dual Particle Fields (Circulating + Ascending Ambient)
    const particlesGroup = new THREE.Group();
    root.add(particlesGroup);

    const maxOrbitalParticles = 160;
    const orbitalPositions = new Float32Array(maxOrbitalParticles * 3);
    for (let i = 0; i < maxOrbitalParticles; i++) {
      const theta = (i / maxOrbitalParticles) * Math.PI * 12;
      const phi = Math.acos(1 - 2 * ((i + 0.5) / maxOrbitalParticles));
      const r = 0.68 + ((i * 29) % 100) / 100 * 0.72;
      orbitalPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      orbitalPositions[i * 3 + 1] = Math.cos(phi) * r * 0.85;
      orbitalPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const orbitalGeo = new THREE.BufferGeometry();
    orbitalGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(orbitalPositions, 3)
    );
    const orbitalParticleMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.026,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const orbitalPoints = new THREE.Points(orbitalGeo, orbitalParticleMat);
    particlesGroup.add(orbitalPoints);

    const maxAmbientParticles = 110;
    const ambientPositions = new Float32Array(maxAmbientParticles * 3);
    for (let i = 0; i < maxAmbientParticles; i++) {
      const angle = (i / maxAmbientParticles) * Math.PI * 8;
      const r = 0.32 + ((i * 41) % 100) / 100 * 1.1;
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
      color: 0xbae6fd,
      size: 0.02,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ambientPoints = new THREE.Points(ambientGeo, ambientParticleMat);
    particlesGroup.add(ambientPoints);

    // 7. OrbitControls
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minDistance = 1.9;
    controls.maxDistance = 6.8;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI - 0.2;
    controls.target.set(0, 0, 0);
    controls.update();
    controls.saveState();

    let isDragging = false;
    const onControlStart = () => {
      isDragging = true;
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
      if (!isDragging) {
        const idealZ = asp < 1 ? Math.min(5.1, 3.6 + (1 - asp) * 2.4) : 3.55;
        if (Math.abs(camera.position.length() - idealZ) < 1.35) {
          camera.position.setLength(idealZ);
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

    // Pre-allocated animation targets
    const clock = new THREE.Clock();
    const currentPrimary = new THREE.Color(0x38bdf8);
    const currentSecondary = new THREE.Color(0xbae6fd);
    const targetPrimary = new THREE.Color(0x38bdf8);
    const targetSecondary = new THREE.Color(0xbae6fd);

    let smoothAmp = 0;
    let currentRotRad = 0;
    let currentZoom = 1;
    let prevActivity: AetherActivityState = livePropsRef.current.activity;
    let shockwaveCooldown = 0;
    let lastResetSignal = livePropsRef.current.resetSignal;

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (document.visibilityState === "hidden") return;

      const delta = Math.min(0.05, clock.getDelta());
      const elapsed = clock.getElapsedTime();
      const {
        activity: act,
        speechAmplitude: rawAmp,
        aerisState: st,
        autoOrbit: orbitFlag,
        resetSignal: curResetSignal,
        animationSettings: animCfg,
      } = livePropsRef.current;

      if (curResetSignal !== lastResetSignal) {
        lastResetSignal = curResetSignal;
        controls.reset();
        const asp = camera.aspect || 1;
        camera.position.set(0, 0.1, asp < 1 ? Math.min(5.1, 3.6 + (1 - asp) * 2.4) : 3.55);
        controls.target.set(0, 0, 0);
        controls.update();
      }

      const budget = resolveAnimationBudget(
        animCfg,
        container.clientWidth < 640,
        isSoftwareGl
      );
      ringsGroup.visible = budget.enableOrbitalRings;
      lightningGroup.visible = budget.enableLightning;
      particlesGroup.visible = budget.enableParticles;

      orbitalGeo.setDrawRange(0, budget.orbitalParticleCount);
      ambientGeo.setDrawRange(0, budget.ambientParticleCount);

      if (act !== prevActivity) {
        if (act === "waking" || act === "success" || act === "speaking") {
          triggerShockwave();
        }
        prevActivity = act;
      }

      const targetAmp = act === "speaking" ? Math.max(rawAmp, 0.16) : rawAmp;
      smoothAmp = THREE.MathUtils.damp(smoothAmp, targetAmp, 14, delta);

      const params = getCoreOrbStateParams(act, smoothAmp);
      targetPrimary.setHex(params.primaryHex);
      targetSecondary.setHex(params.secondaryHex);
      currentPrimary.lerp(targetPrimary, Math.min(1, delta * 6));
      currentSecondary.lerp(targetSecondary, Math.min(1, delta * 6));

      // Spatial transforms synced smoothly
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
      root.scale.setScalar(currentZoom);

      controls.autoRotate = Boolean(
        (orbitFlag || st.orbitAuto) && !st.lockedStay && !isDragging
      );
      controls.autoRotateSpeed =
        act === "sleeping" || act === "offline"
          ? 0.2
          : act === "thinking" || act === "working"
          ? 2.0
          : 0.95;
      controls.update();

      // Core plasma & Fresnel shell
      const breathing =
        params.scaleBias +
        Math.sin(elapsed * params.pulseSpeed) * params.pulseDepth;
      plasmaCoreMesh.scale.setScalar(breathing);
      plasmaCoreMesh.rotation.y += delta * 0.45 * params.ringSpeedMult;
      plasmaMat.uniforms.uTime.value = elapsed;
      plasmaMat.uniforms.uEnergy.value =
        0.25 + smoothAmp * 0.9 + (act === "thinking" || act === "working" ? 0.55 : 0);
      plasmaMat.uniforms.uOpacity.value = params.coreOpacity;
      plasmaMat.uniforms.uPrimaryColor.value.copy(currentPrimary);
      plasmaMat.uniforms.uSecondaryColor.value.copy(currentSecondary);

      fresnelShellMesh.scale.setScalar(breathing * 1.08 + smoothAmp * 0.08);
      fresnelMat.uniforms.uTime.value = elapsed;
      fresnelMat.uniforms.uPower.value = params.fresnelPower;
      fresnelMat.uniforms.uColor.value.copy(currentPrimary);
      fresnelMat.uniforms.uOpacity.value =
        act === "sleeping" || act === "offline" ? 0.32 : 0.68 + smoothAmp * 0.28;

      customCoreGroup.rotation.y += delta * 0.4 * params.ringSpeedMult;
      coreLight.color.copy(currentPrimary);
      coreLight.intensity =
        act === "sleeping" || act === "offline"
          ? 1.1
          : 2.6 + smoothAmp * 2.2;

      // Orbital Rings
      if (budget.enableOrbitalRings) {
        for (let i = 0; i < orbitalRings.length; i++) {
          const ring = orbitalRings[i];
          const dir = i % 2 === 0 ? 1 : -1;
          ring.rotation.z += delta * (0.42 + i * 0.18) * dir * params.ringSpeedMult;
          ring.rotation.y += delta * (0.12 + i * 0.05) * -dir * params.ringSpeedMult;
          orbitalRingMats[i].color.copy(
            i === 0 ? currentSecondary : currentPrimary
          );
          orbitalRingMats[i].opacity =
            (act === "sleeping" || act === "offline" ? 0.35 : 0.88 - i * 0.13);
        }
      }

      // Electrical lightning tendrils
      if (budget.enableLightning) {
        for (let a = 0; a < tendrils.length; a++) {
          const t = tendrils[a];
          const arr = t.positions;
          for (let s = 0; s <= arcSegments; s++) {
            const theta = (s / arcSegments) * Math.PI * 2;
            const wave =
              Math.sin(theta * 6 + elapsed * params.arcSpeed + t.phaseOffset) *
                params.arcEnergy +
              Math.cos(theta * 11 - elapsed * params.arcSpeed * 1.35) *
                params.arcEnergy *
                0.55;
            const r = t.baseRadius * (1 + smoothAmp * 0.14) + wave;
            arr[s * 3] = Math.cos(theta) * r;
            arr[s * 3 + 1] =
              Math.sin(theta * 5 + elapsed * params.arcSpeed * 0.9) *
              params.arcEnergy *
              1.6;
            arr[s * 3 + 2] = Math.sin(theta) * r;
          }
          const attr = t.line.geometry.getAttribute("position") as THREE.BufferAttribute;
          attr.needsUpdate = true;
          t.line.rotation.y +=
            delta * (0.9 + a * 0.35) * (a % 2 === 0 ? 1 : -1) * params.ringSpeedMult;
          t.material.color.copy(currentSecondary);
          t.material.opacity =
            act === "sleeping" || act === "offline"
              ? 0.14
              : Math.min(0.95, 0.36 + smoothAmp * 0.48);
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
          sw.material.opacity = (1 - sw.progress) * 0.55;
        }
      }

      // Particles
      if (budget.enableParticles) {
        orbitalPoints.rotation.y += delta * 0.24 * params.ringSpeedMult;
        orbitalPoints.rotation.x = Math.sin(elapsed * 0.35) * 0.14;
        orbitalParticleMat.color.copy(currentPrimary);
        orbitalParticleMat.opacity =
          act === "sleeping" || act === "offline" ? 0.28 : 0.78;

        const ambAttr = ambientGeo.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < budget.ambientParticleCount; i++) {
          let y = ambientPositions[i * 3 + 1] + delta * params.particleRiseSpeed;
          if (y > 1.25) y = -1.25;
          ambientPositions[i * 3 + 1] = y;
        }
        ambAttr.needsUpdate = true;
        ambientPoints.rotation.y -= delta * 0.12;
        ambientParticleMat.color.copy(currentSecondary);
        ambientParticleMat.opacity =
          act === "sleeping" || act === "offline" ? 0.18 : 0.52;
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      controls.dispose();
      ro?.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      disposeObjectTree(root);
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
