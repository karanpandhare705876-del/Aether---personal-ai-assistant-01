import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  Box,
  Download,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  X,
  Grid,
  FolderOpen,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  DEFAULT_THREE_PARAMS,
  MATERIAL_PRESETS,
  THREE_ARCHETYPES,
  type MaterialPresetId,
  type ThreeArchetypeId,
  type ThreeAssetParams,
  type ThreeAssetStats,
  type ThreeExportFormat,
  applyMaterialEdit,
  buildParametric3DAsset,
  computeAssetStats,
  disposeObject3D,
  exportObject3D,
  normalizeArchetype,
  saveExportedAssetToServer,
  triggerBlobDownload,
} from "../utils/threeAssetGenerator";
import { getAuthHeaders } from "../utils/apiClient";
import { resolve3dProviderForPrompt, useSelfEngineMode } from "../utils/selfEngineMode";
import {
  ATTACHED_ANGEL_COLOR_URL,
  ATTACHED_ANGEL_NORMAL_URL,
  type ImageTo3DAnalysis,
  analyzeImageFor3D,
} from "../utils/imageTo3dAnalyzer";
import { useAerisHologramAttachment } from "../utils/hologramAttachment";

export interface CreativePendingIntent {
  id: string;
  action:
    | "generate_image"
    | "edit_image"
    | "generate_3d_text"
    | "generate_3d_image"
    | "modify_3d_material"
    | "export_3d"
    | "open_creation_studio"
    | "open_video_studio"
    | "open_audio_studio"
    | "open_game_studio";
  studioCategory?: "images" | "3d" | "video" | "audio" | "apps" | "games" | "designs";
  prompt?: string;
  stylePreset?: string;
  aspectRatio?: string;
  archetype?: string;
  materialPreset?: string;
  colorHex?: string;
  exportFormat?: ThreeExportFormat;
  sourceImageDataUrl?: string;
}

export interface Saved3DAsset {
  id: string;
  title: string;
  prompt: string;
  format: string;
  fileUrl: string;
  sizeBytes: number;
  providerUsed: string;
  modelUsed: string;
  isProceduralFallback: boolean;
  createdAt: number;
}

interface ThreeAssetStudioProps {
  initialImageDataUrl?: string | null;
  pendingIntent?: CreativePendingIntent | null;
  onIntentConsumed?: () => void;
  onOpenProviders?: () => void;
  externalPreset?: {
    id: string;
    archetype: ThreeArchetypeId;
    prompt: string;
    mode?: "text" | "angel" | "image-prompt";
  } | null;
  externalOpenAsset?: {
    id: string;
    asset: Saved3DAsset;
  } | null;
  onLibraryChanged?: () => void;
  hideInternalLibraryTab?: boolean;
}

type LightingPreset = "studio" | "sunset" | "neon" | "daylight";
type BackgroundPreset = "obsidian" | "slate" | "gallery" | "midnight";
type DockTab = "generate" | "edit" | "lighting" | "export" | "library";

const BG_MAP: Record<BackgroundPreset, { hex: string; grid: string; label: string }> = {
  obsidian: { hex: "#0b0f17", grid: "#1e293b", label: "Obsidian" },
  slate: { hex: "#161f2e", grid: "#334155", label: "Studio Slate" },
  gallery: { hex: "#d8dde6", grid: "#94a3b8", label: "Light Gallery" },
  midnight: { hex: "#040814", grid: "#172554", label: "Midnight" },
};

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (ext) {
      const name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
      return /swiftshader|llvmpipe|software|angle.*swift/i.test(name);
    }
  } catch {
    // ignore
  }
  return false;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ThreeAssetStudio: React.FC<ThreeAssetStudioProps> = ({
  initialImageDataUrl,
  pendingIntent,
  onIntentConsumed,
  onOpenProviders,
  externalPreset,
  externalOpenAsset,
  onLibraryChanged,
  hideInternalLibraryTab = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const activeGroupRef = useRef<THREE.Group | null>(null);
  const activeClipsRef = useRef<THREE.AnimationClip[]>([]);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const rafRef = useRef<number>(0);
  const renderPendingRef = useRef<boolean>(false);
  const isAnimatingRef = useRef<boolean>(false);
  const autoRotateRef = useRef<boolean>(false);
  const wireframeRef = useRef<boolean>(false);
  const softwareGlRef = useRef<boolean>(false);

  const [params, setParams] = useState<ThreeAssetParams>(() => ({
    ...DEFAULT_THREE_PARAMS,
    archetype: initialImageDataUrl ? "image-relief" : "eagle",
    sourceImageDataUrl: initialImageDataUrl || undefined,
  }));
  const [selfEngineMode] = useSelfEngineMode();
  const {
    attachment: aerisHoloAttachment,
    saveAttachment: saveAerisHoloAttachment,
    removeAttachment: removeAerisHoloAttachment,
    restoreAngelPreset,
  } = useAerisHologramAttachment();
  const [imageAnalysis, setImageAnalysis] = useState<ImageTo3DAnalysis | null>(null);
  const [providerChoice, setProviderChoice] = useState<"auto" | "local" | "self-hosted-3d" | "meshy" | "tripo">("local");
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>("studio");
  const [bgPreset, setBgPreset] = useState<BackgroundPreset>("obsidian");
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [animPlaying, setAnimPlaying] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>("generate");
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState<ThreeExportFormat | "save" | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("Ready · Parametric PBR engine active");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeProviderInfo, setActiveProviderInfo] = useState<{
    providerUsed: string;
    modelUsed: string;
    isProcedural: boolean;
  }>({
    providerUsed: "three-parametric",
    modelUsed: "aether-pbr-mesh-v1",
    isProcedural: true,
  });
  const [stats, setStats] = useState<ThreeAssetStats | null>(null);
  const [activeJob, setActiveJob] = useState<{ id: string; progress: number; stage: string } | null>(null);
  const [savedAssets, setSavedAssets] = useState<Saved3DAsset[]>([]);
  const [webglReady, setWebglReady] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const texInputRef = useRef<HTMLInputElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastConsumedIntentRef = useRef<string | null>(null);
  const lastExternalPresetIdRef = useRef<string | null>(null);
  const lastExternalAssetIdRef = useRef<string | null>(null);

  const renderFrame = useCallback(() => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
  }, []);

  const requestRender = useCallback(() => {
    if (isAnimatingRef.current || autoRotateRef.current) return;
    if (renderPendingRef.current) return;
    renderPendingRef.current = true;
    rafRef.current = requestAnimationFrame(() => {
      renderPendingRef.current = false;
      controlsRef.current?.update();
      renderFrame();
    });
  }, [renderFrame]);

  const frameCameraOnObject = useCallback((obj: THREE.Object3D) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 1);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const dist = (maxDim / (2 * Math.tan(fov / 2))) * 1.48;
    camera.position.set(center.x + dist * 0.68, center.y + dist * 0.42, center.z + dist * 0.92);
    controls.target.copy(center);
    controls.minDistance = maxDim * 0.35;
    controls.maxDistance = maxDim * 6;
    controls.update();
    requestRender();
  }, [requestRender]);

  const applyWireframeFlag = useCallback((wf: boolean) => {
    wireframeRef.current = wf;
    activeGroupRef.current?.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m && "wireframe" in m) {
            (m as THREE.MeshStandardMaterial).wireframe = wf;
            m.needsUpdate = true;
          }
        });
      }
    });
    requestRender();
  }, [requestRender]);

  const installActiveObject = useCallback(
    (group: THREE.Group, animations: THREE.AnimationClip[], nextStats: ThreeAssetStats) => {
      const scene = sceneRef.current;
      if (!scene) return;
      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
        mixerRef.current = null;
      }
      if (activeGroupRef.current) {
        scene.remove(activeGroupRef.current);
        disposeObject3D(activeGroupRef.current);
      }
      activeGroupRef.current = group;
      activeClipsRef.current = animations;
      scene.add(group);
      if (wireframeRef.current) {
        applyWireframeFlag(true);
      }
      if (animations.length > 0 && animPlaying) {
        const mixer = new THREE.AnimationMixer(group);
        mixer.clipAction(animations[0]).play();
        mixerRef.current = mixer;
        isAnimatingRef.current = true;
      } else {
        isAnimatingRef.current = false;
      }
      setStats(nextStats);
      frameCameraOnObject(group);
    },
    [animPlaying, applyWireframeFlag, frameCameraOnObject]
  );

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: false,
      });
    } catch {
      setWebglError("WebGL could not be initialized on this device/browser.");
      return;
    }

    const software = detectSoftwareGl(renderer.getContext());
    softwareGlRef.current = software;
    renderer.setPixelRatio(software ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !software;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_MAP.obsidian.hex);
    sceneRef.current = scene;

    // Mandatory RoomEnvironment IBL
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      150
    );
    camera.position.set(4.6, 3.0, 5.4);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !software;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.target.set(0, 1.3, 0);
    controls.addEventListener("change", () => requestRender());
    controlsRef.current = controls;

    // 3-point warm/cool + Hemisphere lighting
    const hemi = new THREE.HemisphereLight(0xdceeff, 0x262936, 0.95);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const key = new THREE.DirectionalLight(0xfff1dc, 2.3);
    key.position.set(6, 9, 6);
    key.castShadow = !software;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    keyLightRef.current = key;

    const rim = new THREE.DirectionalLight(0x7cc8ff, 1.15);
    rim.position.set(-6, 4.5, -5);
    scene.add(rim);
    rimLightRef.current = rim;

    const grid = new THREE.GridHelper(14, 14, 0x334155, 0x1e293b);
    grid.position.y = 0;
    scene.add(grid);
    gridRef.current = grid;

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.ShadowMaterial({ opacity: 0.3 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.004;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError("WebGL context was lost. Please reload the 3D Studio.");
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(100, container.clientWidth);
      const h = Math.max(180, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    // Continuous loop active only when animating or auto-rotating
    let alive = true;
    let lastTime = performance.now();
    const tick = () => {
      if (!alive) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const needLoop = isAnimatingRef.current || autoRotateRef.current;
      if (needLoop) {
        if (mixerRef.current && isAnimatingRef.current) {
          mixerRef.current.update(dt);
        }
        if (autoRotateRef.current && activeGroupRef.current) {
          controls.autoRotate = true;
          controls.autoRotateSpeed = 2.0;
        } else {
          controls.autoRotate = false;
        }
        controls.update();
        renderer.render(scene, camera);
        rafRef.current = requestAnimationFrame(tick);
      } else {
        controls.autoRotate = false;
        setTimeout(() => {
          if (alive) rafRef.current = requestAnimationFrame(tick);
        }, 120);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    setWebglReady(true);

    return () => {
      alive = false;
      cancelAnimationFrame(rafRef.current);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (activeGroupRef.current) {
        scene.remove(activeGroupRef.current);
        disposeObject3D(activeGroupRef.current);
        activeGroupRef.current = null;
      }
      envTarget.dispose();
      controls.dispose();
      renderer.dispose();
    };
  }, [requestRender]);

  // Lighting presets
  useEffect(() => {
    const key = keyLightRef.current;
    const rim = rimLightRef.current;
    const hemi = hemiLightRef.current;
    if (!key || !rim || !hemi) return;
    if (lightingPreset === "studio") {
      key.color.set(0xfff1dc); key.intensity = 2.3; key.position.set(6, 9, 6);
      rim.color.set(0x7cc8ff); rim.intensity = 1.15;
      hemi.color.set(0xdceeff); hemi.groundColor.set(0x262936); hemi.intensity = 0.95;
    } else if (lightingPreset === "sunset") {
      key.color.set(0xffb36b); key.intensity = 2.9; key.position.set(-8, 4.5, 5);
      rim.color.set(0x6366f1); rim.intensity = 1.3;
      hemi.color.set(0xfed7aa); hemi.groundColor.set(0x312e81); hemi.intensity = 0.75;
    } else if (lightingPreset === "neon") {
      key.color.set(0x38bdf8); key.intensity = 2.5; key.position.set(5, 7, 5);
      rim.color.set(0xf472b6); rim.intensity = 2.1;
      hemi.color.set(0x0ea5e9); hemi.groundColor.set(0x1e1b4b); hemi.intensity = 0.7;
    } else {
      key.color.set(0xffffff); key.intensity = 2.6; key.position.set(4, 12, 4);
      rim.color.set(0xbae6fd); rim.intensity = 0.9;
      hemi.color.set(0xf0f9ff); hemi.groundColor.set(0x64748b); hemi.intensity = 1.25;
    }
    requestRender();
  }, [lightingPreset, requestRender]);

  // Background presets
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const cfg = BG_MAP[bgPreset];
    scene.background = new THREE.Color(cfg.hex);
    if (gridRef.current) {
      scene.remove(gridRef.current);
      const nextGrid = new THREE.GridHelper(14, 14, cfg.grid, cfg.grid);
      scene.add(nextGrid);
      gridRef.current = nextGrid;
    }
    requestRender();
  }, [bgPreset, requestRender]);

  // Auto-rotate / animation sync
  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    if (activeClipsRef.current.length === 0) {
      isAnimatingRef.current = false;
      return;
    }
    if (animPlaying && activeGroupRef.current) {
      if (!mixerRef.current) {
        mixerRef.current = new THREE.AnimationMixer(activeGroupRef.current);
        mixerRef.current.clipAction(activeClipsRef.current[0]).play();
      }
      isAnimatingRef.current = true;
    } else {
      isAnimatingRef.current = false;
    }
  }, [animPlaying]);

  const loadSavedLibrary = useCallback(async () => {
    try {
      const resp = await fetch("/api/creative/assets?kind=3d", {
        headers: getAuthHeaders(),
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as { assets?: Saved3DAsset[] };
      setSavedAssets(data.assets ?? []);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void loadSavedLibrary();
  }, [loadSavedLibrary]);

  const buildLocalModel = useCallback(
    async (nextParams: ThreeAssetParams, statusOverride?: string) => {
      setBusy(true);
      setErrorMsg(null);
      try {
        const built = await buildParametric3DAsset(nextParams);
        installActiveObject(built.group, built.animations, built.stats);
        setActiveProviderInfo({
          providerUsed: "three-parametric",
          modelUsed: `aether-pbr-${built.archetype}`,
          isProcedural: true,
        });
        setStatusMsg(
          statusOverride ||
            `Built ${built.archetype} (${built.stats.meshCount} parts, ${built.stats.triangles.toLocaleString()} tris) · PBR parametric mesh`
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to build 3D model.");
      } finally {
        setBusy(false);
      }
    },
    [installActiveObject]
  );

  // Build initial model once WebGL is ready
  useEffect(() => {
    if (!webglReady) return;
    void buildLocalModel(params);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglReady]);

  // Apply live material/scale/component edits cleanly without rebuilding geometry
  const handleApplyEdits = useCallback(
    (patch: Partial<ThreeAssetParams>) => {
      setParams((prev) => {
        const updated = { ...prev, ...patch };
        if (activeGroupRef.current && patch.archetype === undefined && patch.detailLevel === undefined && patch.sourceImageDataUrl === undefined) {
          applyMaterialEdit(activeGroupRef.current, updated);
          setStats(computeAssetStats(activeGroupRef.current, activeClipsRef.current));
          requestRender();
        }
        return updated;
      });
    },
    [requestRender]
  );

  const loadGlbFromUrl = useCallback(
    async (url: string, label: string, providerUsed: string, modelUsed: string, isProcedural: boolean) => {
      setBusy(true);
      setErrorMsg(null);
      try {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(url);
        const root = gltf.scene || new THREE.Group();
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        if (!box.isEmpty()) {
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const scale = 3.2 / Math.max(size.x, size.y, size.z, 0.01);
          root.scale.multiplyScalar(scale);
          root.updateMatrixWorld(true);
          const b2 = new THREE.Box3().setFromObject(root);
          const c2 = new THREE.Vector3();
          b2.getCenter(c2);
          root.position.set(-c2.x, -b2.min.y, -c2.z);
        }
        installActiveObject(root, gltf.animations ?? [], computeAssetStats(root, gltf.animations ?? []));
        setActiveProviderInfo({ providerUsed, modelUsed, isProcedural });
        setStatusMsg(`Loaded ${label} via GLTFLoader`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not load GLB asset.");
      } finally {
        setBusy(false);
      }
    },
    [installActiveObject]
  );

  const handleGenerate = useCallback(
    async (overrideParams?: Partial<ThreeAssetParams>, explicitApi = false) => {
      const targetParams: ThreeAssetParams = { ...params, ...overrideParams };
      setParams(targetParams);
      setBusy(true);
      setErrorMsg(null);
      setActiveJob(null);
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }

      try {
        const promptText = targetParams.prompt || `3D ${targetParams.archetype}`;
        const mappedProvider = resolve3dProviderForPrompt(promptText, {
          selectedProvider: providerChoice,
          explicitApi,
          mode: selfEngineMode,
        });
        const resp = await fetch("/api/creative/3d/generate", {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            prompt: promptText,
            archetypeOverride: overrideParams?.archetype,
            preferredProvider: mappedProvider,
            sourceImageDataUrl: targetParams.sourceImageDataUrl,
            materialPreset: targetParams.materialPreset,
            colorHex: targetParams.colorHex,
          }),
        });
        const data = (await resp.json()) as {
          mode?: "cloud-async" | "parametric-local";
          job?: {
            id: string;
            status: string;
            progress: number;
            stage: string;
            providerUsed?: string;
            modelUsed?: string;
            error?: string;
            resultAssetIds?: string[];
          };
          blueprint?: {
            archetype?: string;
            fallbackReason?: string;
            providerUsed?: string;
            modelUsed?: string;
          };
          error?: string;
        };

        if (!resp.ok) throw new Error(data.error || "3D generation request failed.");

        if (data.mode === "cloud-async" && data.job?.id) {
          const jobId = data.job.id;
          setActiveJob({ id: jobId, progress: data.job.progress || 8, stage: data.job.stage || "Queued cloud 3D job" });
          setStatusMsg("Cloud 3D job started…");
          pollTimerRef.current = setInterval(async () => {
            try {
              const jr = await fetch(`/api/creative/jobs/${encodeURIComponent(jobId)}`, {
                headers: getAuthHeaders(),
              });
              const jd = (await jr.json()) as {
                job?: {
                  status: string;
                  progress: number;
                  stage: string;
                  error?: string;
                  providerUsed?: string;
                  modelUsed?: string;
                  resultAssetIds?: string[];
                };
              };
              const job = jd.job;
              if (!job) return;
              setActiveJob({ id: jobId, progress: job.progress, stage: job.stage });
              if (job.status === "completed" && job.resultAssetIds && job.resultAssetIds.length > 0) {
                clearInterval(pollTimerRef.current!);
                pollTimerRef.current = null;
                setActiveJob(null);
                const fileUrl = `/api/creative/assets/${encodeURIComponent(job.resultAssetIds[0])}/file`;
                await loadGlbFromUrl(
                  fileUrl,
                  "cloud 3D GLB",
                  job.providerUsed || "meshy-api",
                  job.modelUsed || "text-to-3d",
                  false
                );
                void loadSavedLibrary();
              } else if (job.status === "failed" || job.status === "cancelled") {
                clearInterval(pollTimerRef.current!);
                pollTimerRef.current = null;
                setActiveJob(null);
                setErrorMsg(job.error || `3D job ${job.status}. Falling back to local PBR mesh.`);
                await buildLocalModel(targetParams);
              }
            } catch {
              // retry poll
            }
          }, 3000);
          setBusy(false);
          return;
        }

        // Local parametric PBR model
        const resolvedArch =
          targetParams.sourceImageDataUrl && targetParams.archetype === "image-relief"
            ? "image-relief"
            : overrideParams?.archetype
            ? normalizeArchetype(overrideParams.archetype)
            : data.blueprint?.archetype
            ? normalizeArchetype(data.blueprint.archetype)
            : targetParams.archetype;

        await buildLocalModel(
          { ...targetParams, archetype: resolvedArch },
          data.blueprint?.fallbackReason
            ? `Built parametric ${resolvedArch} PBR mesh (${data.blueprint.fallbackReason})`
            : undefined
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "3D generation failed.");
        setBusy(false);
      }
    },
    [buildLocalModel, loadGlbFromUrl, loadSavedLibrary, params, providerChoice, selfEngineMode]
  );

  const handleCancelJob = async () => {
    if (!activeJob) return;
    await fetch(`/api/creative/jobs/${encodeURIComponent(activeJob.id)}/cancel`, {
      method: "POST",
      headers: getAuthHeaders(),
    }).catch(() => {});
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setActiveJob(null);
    setStatusMsg("3D job cancelled.");
  };

  const handleExport = useCallback(
    async (format: ThreeExportFormat, saveToLib = false) => {
      const obj = activeGroupRef.current;
      if (!obj || exportBusy) return;
      setExportBusy(saveToLib ? "save" : format);
      setErrorMsg(null);
      try {
        const res = await exportObject3D(obj, format, activeClipsRef.current);
        const slug = params.archetype.replace(/[^a-z0-9-]+/gi, "-");
        const filename = `aether-${slug}-${Date.now()}.${res.extension}`;
        if (saveToLib) {
          const saved = await saveExportedAssetToServer({
            title: params.prompt?.slice(0, 60) || `AETHER ${params.archetype}`,
            prompt: params.prompt || params.archetype,
            format: res.extension,
            base64: res.base64,
            providerUsed: activeProviderInfo.providerUsed,
            modelUsed: activeProviderInfo.modelUsed,
            isProceduralFallback: activeProviderInfo.isProcedural,
            archetype: params.archetype,
            polyCount: stats?.triangles,
            vertexCount: stats?.vertices,
            hasAnimation: Boolean(stats && stats.animationCount > 0),
            metadata: { stats, archetype: params.archetype, materialPreset: params.materialPreset },
          });
          setStatusMsg(
            saved
              ? `Saved real .${format.toUpperCase()} (${formatBytes(saved.sizeBytes)}) to Library`
              : `Saved .${format.toUpperCase()}`
          );
          await loadSavedLibrary();
          onLibraryChanged?.();
        } else {
          triggerBlobDownload(res.blob, filename);
          setStatusMsg(`Exported genuine .${format.toUpperCase()} (${formatBytes(res.sizeBytes)})`);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : `Failed to export .${format.toUpperCase()}.`);
      } finally {
        setExportBusy(null);
      }
    },
    [activeProviderInfo, exportBusy, loadSavedLibrary, onLibraryChanged, params, stats]
  );

  // Consume natural-language creative intents routed from AETHER Brain / AERIS
  useEffect(() => {
    if (!webglReady || !pendingIntent || pendingIntent.id === lastConsumedIntentRef.current) return;
    lastConsumedIntentRef.current = pendingIntent.id;
    onIntentConsumed?.();

    if (pendingIntent.action === "modify_3d_material") {
      const preset = MATERIAL_PRESETS.find((p) => p.id === pendingIntent.materialPreset);
      setDockTab("edit");
      handleApplyEdits({
        materialPreset: (pendingIntent.materialPreset as MaterialPresetId) || "metallic-blue",
        colorHex: pendingIntent.colorHex || preset?.color || "#1d4ed8",
        roughness: preset?.roughness ?? 0.24,
        metalness: preset?.metalness ?? 0.88,
      });
      setStatusMsg(`Applied ${pendingIntent.materialPreset || "metallic-blue"} PBR material`);
    } else if (pendingIntent.action === "export_3d" && pendingIntent.exportFormat) {
      setDockTab("export");
      void handleExport(pendingIntent.exportFormat, false);
    } else if (pendingIntent.action === "generate_3d_image") {
      setDockTab("generate");
      void handleGenerate({
        archetype: "image-relief",
        prompt: pendingIntent.prompt || "Image to 3D relief model",
        sourceImageDataUrl: pendingIntent.sourceImageDataUrl || initialImageDataUrl || undefined,
      });
    } else if (pendingIntent.action === "generate_3d_text") {
      setDockTab("generate");
      const preset = MATERIAL_PRESETS.find((p) => p.id === pendingIntent.materialPreset);
      void handleGenerate({
        archetype: normalizeArchetype(pendingIntent.archetype),
        prompt: pendingIntent.prompt || params.prompt,
        materialPreset: (pendingIntent.materialPreset as MaterialPresetId) || "auto",
        colorHex: pendingIntent.colorHex || preset?.color || params.colorHex,
      });
    }
  }, [
    handleApplyEdits,
    handleExport,
    handleGenerate,
    initialImageDataUrl,
    onIntentConsumed,
    params.colorHex,
    params.prompt,
    pendingIntent,
    webglReady,
  ]);

  const handleApplyToAerisHologram = useCallback(() => {
    const label =
      params.prompt?.trim() ||
      THREE_ARCHETYPES.find((a) => a.id === params.archetype)?.label ||
      "Custom 3D Hologram";
    const isAngel = params.archetype === "angel-hologram";
    const isImg = params.archetype === "image-relief" && Boolean(params.sourceImageDataUrl);
    saveAerisHoloAttachment({
      id: isAngel ? "celestial-angel-default-v1" : `studio-${params.archetype}-${Date.now()}`,
      name: label.slice(0, 40),
      sourceType: isAngel ? "angel-hologram" : isImg ? "image-to-3d" : "procedural",
      archetype: params.archetype,
      sourceImageUrl: params.sourceImageDataUrl,
      normalMapUrl: params.normalMapDataUrl,
      materialPreset: params.materialPreset,
      colorHex: params.colorHex,
      conversionMethod: activeProviderInfo.isProcedural
        ? isAngel
          ? "Local Multi-Part 3D Sculpture + Projected Artwork & Normal Map"
          : isImg
          ? "Local Dual-Shell Volumetric 3D Relief"
          : "Local Parametric PBR 3D Geometry"
        : `Cloud 3D (${activeProviderInfo.providerUsed})`,
      honestNote:
        imageAnalysis?.honestNote ||
        (activeProviderInfo.isProcedural
          ? "Local procedural 3D approximation displayed with holographic shaders beside AERIS."
          : "Generated by configured cloud 3D API."),
      scale: aerisHoloAttachment?.scale ?? 0.72,
      offsetX: aerisHoloAttachment?.offsetX ?? 1.52,
      offsetY: aerisHoloAttachment?.offsetY ?? 0.06,
      offsetZ: aerisHoloAttachment?.offsetZ ?? -0.18,
      rotationSpeed: aerisHoloAttachment?.rotationSpeed ?? 0.34,
      opacity: aerisHoloAttachment?.opacity ?? 0.9,
      holoTint: "#38bdf8",
      enabled: true,
      updatedAt: Date.now(),
    });
    setStatusMsg(`Attached "${label.slice(0, 32)}" to AERIS Hologram (saved across restarts)`);
  }, [activeProviderInfo, aerisHoloAttachment, imageAnalysis, params, saveAerisHoloAttachment]);

  const handleLoadAngelPreset = useCallback(async () => {
    const analysis = await analyzeImageFor3D(ATTACHED_ANGEL_COLOR_URL, "celestial angel hologram");
    setImageAnalysis(analysis);
    await handleGenerate({
      archetype: "angel-hologram",
      prompt: "Celestial Angel Hologram",
      sourceImageDataUrl: ATTACHED_ANGEL_COLOR_URL,
      normalMapDataUrl: ATTACHED_ANGEL_NORMAL_URL,
      materialPreset: "auto",
      colorHex: "#7dd3fc",
      detailLevel: "high",
    });
  }, [handleGenerate]);

  const handleUpload3DRefImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const dataUrl = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result ?? ""));
      r.readAsDataURL(file);
    });
    e.target.value = "";
    const analysis = await analyzeImageFor3D(dataUrl, file.name);
    setImageAnalysis(analysis);
    const chosenArch = analysis.suggestedArchetype === "angel-hologram" ? "angel-hologram" : "image-relief";
    void handleGenerate({
      archetype: chosenArch,
      sourceImageDataUrl: dataUrl,
      prompt: `Image-to-3D from ${file.name}`,
    });
  };

  const handleUploadTexture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const dataUrl = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result ?? ""));
      r.readAsDataURL(file);
    });
    e.target.value = "";
    handleApplyEdits({ referenceTextureDataUrl: dataUrl });
    setStatusMsg(`Applied reference texture: ${file.name}`);
  };

  const handleDeleteAsset = async (id: string) => {
    await fetch(`/api/creative/assets/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    }).catch(() => {});
    void loadSavedLibrary();
    onLibraryChanged?.();
  };

  useEffect(() => {
    if (!webglReady || !externalPreset || externalPreset.id === lastExternalPresetIdRef.current) return;
    lastExternalPresetIdRef.current = externalPreset.id;
    setDockOpen(true);
    setDockTab("generate");
    if (externalPreset.mode === "angel") {
      void handleLoadAngelPreset();
    } else if (externalPreset.mode === "image-prompt") {
      imageInputRef.current?.click();
    } else {
      void handleGenerate({
        archetype: externalPreset.archetype,
        prompt: externalPreset.prompt,
      });
    }
  }, [externalPreset, handleGenerate, handleLoadAngelPreset, webglReady]);

  useEffect(() => {
    if (!webglReady || !externalOpenAsset || externalOpenAsset.id === lastExternalAssetIdRef.current) return;
    lastExternalAssetIdRef.current = externalOpenAsset.id;
    const asset = externalOpenAsset.asset;
    if (asset.format === "glb" || asset.format === "gltf") {
      void loadGlbFromUrl(
        asset.fileUrl,
        asset.title,
        asset.providerUsed,
        asset.modelUsed,
        asset.isProceduralFallback
      );
    } else {
      setParams((p) => ({ ...p, prompt: asset.prompt }));
      setStatusMsg(`Loaded prompt for "${asset.title}" (.${asset.format.toUpperCase()}).`);
    }
  }, [externalOpenAsset, loadGlbFromUrl, webglReady]);

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-[#070b15] overflow-hidden">
      {/* Top Viewer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0b1120] px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100">
            <Box className="h-3.5 w-3.5 text-sky-400" />
            <span>3D Asset Studio</span>
          </span>
          <span className="rounded-md border border-slate-700 bg-[#060913] px-2 py-0.5 text-[10px] font-mono text-sky-300">
            {activeProviderInfo.isProcedural ? "Local PBR Mesh" : activeProviderInfo.providerUsed}
          </span>
          {stats && (
            <span className="hidden sm:inline text-[11px] font-mono text-slate-400">
              {stats.meshCount} parts · {stats.vertices.toLocaleString()} verts · {stats.triangles.toLocaleString()} tris
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !wireframe;
              setWireframe(next);
              applyWireframeFlag(next);
            }}
            title="Toggle Wireframe"
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] cursor-pointer ${
              wireframe
                ? "border-sky-500 bg-sky-600/25 text-sky-200"
                : "border-slate-700 bg-[#060913] text-slate-300 hover:text-white"
            }`}
          >
            <Grid className="h-3 w-3" />
            <span className="hidden sm:inline">Wire</span>
          </button>
          <button
            type="button"
            onClick={() => setAnimPlaying((p) => !p)}
            disabled={!stats || stats.animationCount === 0}
            title="Play/Pause Animation"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#060913] px-2 py-1 text-[11px] text-slate-300 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            {animPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span className="hidden sm:inline">Anim</span>
          </button>
          <button
            type="button"
            onClick={() => setAutoRotate((r) => !r)}
            title="Auto-rotate"
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] cursor-pointer ${
              autoRotate
                ? "border-sky-500 bg-sky-600/25 text-sky-200"
                : "border-slate-700 bg-[#060913] text-slate-300 hover:text-white"
            }`}
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Orbit</span>
          </button>
          <button
            type="button"
            onClick={() => activeGroupRef.current && frameCameraOnObject(activeGroupRef.current)}
            className="rounded-lg border border-slate-700 bg-[#060913] px-2 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Dedicated Empty WebGL Viewport (NO backdrop-filter over canvas) */}
      <div className="relative h-[340px] sm:h-[420px] w-full bg-[#0b0f17]">
        <div ref={mountRef} className="h-full w-full" />
        {(busy || activeJob) && (
          <div className="absolute top-3 left-3 flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0b1120] px-3 py-1.5 text-xs text-slate-100">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
            <span>
              {activeJob ? `${activeJob.stage} (${activeJob.progress}%)` : "Building 3D geometry…"}
            </span>
            {activeJob && (
              <button
                type="button"
                onClick={handleCancelJob}
                className="ml-1 rounded px-1.5 py-0.5 text-[10px] bg-rose-600/30 text-rose-200 hover:bg-rose-600 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        )}
        {webglError && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#070b15] p-6 text-center text-sm text-rose-300">
            <div className="max-w-sm space-y-2">
              <AlertCircle className="h-6 w-6 mx-auto text-rose-400" />
              <p>{webglError}</p>
            </div>
          </div>
        )}
      </div>

      {/* Status & Error Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#090e1a] px-3 py-1.5 text-[11px] text-slate-400">
        <span className="truncate">{statusMsg}</span>
        {errorMsg && (
          <span className="text-rose-300 truncate">{errorMsg}</span>
        )}
        <button
          type="button"
          onClick={() => setDockOpen((o) => !o)}
          className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 cursor-pointer"
        >
          <span>{dockOpen ? "Hide Controls" : "Show Controls"}</span>
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Collapsible Bottom Control Dock */}
      {dockOpen && (
        <div className="border-t border-slate-800 bg-[#0b1120] p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs border-b border-slate-800 pb-2">
            {(
              [
                { id: "generate", label: "Generate", icon: Sparkles },
                { id: "edit", label: "Edit & PBR", icon: Sliders },
                { id: "lighting", label: "Lighting", icon: Sun },
                { id: "export", label: "Export", icon: Download },
                ...(!hideInternalLibraryTab
                  ? [{ id: "library" as const, label: `Library (${savedAssets.length})`, icon: FolderOpen }]
                  : []),
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDockTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium cursor-pointer ${
                    dockTab === t.id
                      ? "bg-sky-600 text-white"
                      : "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {dockTab === "generate" && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={params.prompt || ""}
                  onChange={(e) => setParams((p) => ({ ...p, prompt: e.target.value }))}
                  placeholder="Create a realistic 3D eagle with detailed feathers and spread wings..."
                  className="flex-1 rounded-xl border border-slate-700 bg-[#060913] px-3 py-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
                <select
                  value={providerChoice}
                  onChange={(e) => setProviderChoice(e.target.value as typeof providerChoice)}
                  className="rounded-xl border border-slate-700 bg-[#060913] px-3 py-2 text-xs text-slate-200 cursor-pointer"
                >
                  <option value="local">Local Parametric PBR (Default)</option>
                  <option value="self-hosted-3d">Self-Hosted TripoSR / Hunyuan3D (0 API Key)</option>
                  <option value="auto">Auto (Self-Hosted → Cloud → Local PBR)</option>
                  <option value="meshy">Meshy Text/Image-to-3D</option>
                  <option value="tripo">Tripo3D Text/Image-to-3D</option>
                </select>
                {selfEngineMode !== "local-only" && (
                  <button
                    type="button"
                    onClick={() => void handleGenerate(undefined, true)}
                    disabled={busy}
                    title="Explicitly try cloud 3D API for this generation (falls back to local PBR)"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#060913] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-600 hover:text-white disabled:opacity-45 cursor-pointer"
                  >
                    <span>Use API</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-45 cursor-pointer"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  <span>Generate 3D</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {THREE_ARCHETYPES.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => void handleGenerate({ archetype: a.id, prompt: `3D ${a.label}` })}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      params.archetype === a.id
                        ? "border-sky-500 bg-sky-600/20 text-sky-200"
                        : "border-slate-800 bg-[#060913] text-slate-400 hover:text-white"
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUpload3DRefImage}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#060913] px-3 py-1.5 text-slate-200 hover:border-sky-500/60 cursor-pointer"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-sky-400" />
                  <span>Image-to-3D Relief / Mesh</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLoadAngelPreset()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600/60 bg-sky-950/40 px-3 py-1.5 text-sky-200 hover:bg-sky-900/50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                  <span>Load Celestial Angel</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyToAerisHologram}
                  data-testid="apply-to-aeris-hologram-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-500 cursor-pointer"
                >
                  <Box className="h-3.5 w-3.5" />
                  <span>Apply to AERIS Hologram</span>
                </button>
                {aerisHoloAttachment && (
                  <button
                    type="button"
                    onClick={() => {
                      removeAerisHoloAttachment();
                      setStatusMsg("Removed companion 3D object from AERIS Hologram.");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-800/70 bg-rose-950/40 px-2.5 py-1.5 text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Detach</span>
                  </button>
                )}
                {!aerisHoloAttachment && (
                  <button
                    type="button"
                    onClick={() => {
                      restoreAngelPreset();
                      setStatusMsg("Restored Celestial Angel Hologram beside AERIS.");
                    }}
                    className="rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-1.5 text-slate-300 hover:text-white cursor-pointer"
                  >
                    Restore Angel
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void handleGenerate({
                      detailLevel: params.detailLevel === "high" ? "standard" : "high",
                    })
                  }
                  className="rounded-lg border border-slate-700 bg-[#060913] px-3 py-1.5 text-slate-300 hover:text-white cursor-pointer"
                >
                  Detail: {params.detailLevel === "high" ? "High" : "Standard"}
                </button>
                {onOpenProviders && (
                  <button
                    type="button"
                    onClick={onOpenProviders}
                    className="rounded-lg border border-slate-700 bg-[#060913] px-3 py-1.5 text-sky-300 hover:text-white cursor-pointer"
                  >
                    Cloud 3D Providers
                  </button>
                )}
              </div>

              {imageAnalysis && (
                <div className="rounded-xl border border-slate-800 bg-[#060913] p-2.5 text-[11px] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-sky-200">{imageAnalysis.conversionLabel}</span>
                    <span className="text-slate-400 font-mono">
                      {imageAnalysis.width}×{imageAnalysis.height} · {imageAnalysis.backgroundMode} BG ·{" "}
                      {Math.round(imageAnalysis.symmetryScore * 100)}% sym
                    </span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">{imageAnalysis.honestNote}</p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">Palette:</span>
                    {imageAnalysis.dominantColors.map((hex) => (
                      <span
                        key={hex}
                        title={hex}
                        className="h-3.5 w-3.5 rounded border border-white/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {dockTab === "edit" && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {MATERIAL_PRESETS.map((mp) => (
                  <button
                    key={mp.id}
                    type="button"
                    onClick={() =>
                      handleApplyEdits({
                        materialPreset: mp.id,
                        colorHex: mp.color,
                        roughness: mp.roughness,
                        metalness: mp.metalness,
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                      params.materialPreset === mp.id
                        ? "border-sky-500 bg-sky-600/20 text-white"
                        : "border-slate-800 bg-[#060913] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-white/20"
                      style={{ backgroundColor: mp.color }}
                    />
                    <span>{mp.label}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1 text-slate-400">
                  <div className="flex justify-between">
                    <span>Color</span>
                    <span className="font-mono text-slate-200">{params.colorHex}</span>
                  </div>
                  <input
                    type="color"
                    value={params.colorHex}
                    onChange={(e) =>
                      handleApplyEdits({
                        colorHex: e.target.value,
                        materialPreset: params.materialPreset === "auto" ? "metallic-blue" : params.materialPreset,
                      })
                    }
                    className="h-8 w-full rounded cursor-pointer bg-transparent border border-slate-700"
                  />
                </label>
                <label className="space-y-1 text-slate-400">
                  <div className="flex justify-between">
                    <span>Roughness</span>
                    <span className="font-mono text-slate-200">{params.roughness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.04"
                    max="1"
                    step="0.02"
                    value={params.roughness}
                    onChange={(e) =>
                      handleApplyEdits({
                        roughness: Number(e.target.value),
                        materialPreset: params.materialPreset === "auto" ? "clay" : params.materialPreset,
                      })
                    }
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="space-y-1 text-slate-400">
                  <div className="flex justify-between">
                    <span>Metalness</span>
                    <span className="font-mono text-slate-200">{params.metalness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.02"
                    value={params.metalness}
                    onChange={(e) =>
                      handleApplyEdits({
                        metalness: Number(e.target.value),
                        materialPreset: params.materialPreset === "auto" ? "chrome" : params.materialPreset,
                      })
                    }
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="space-y-1 text-slate-400">
                  <div className="flex justify-between">
                    <span>Width / Scale X</span>
                    <span className="font-mono text-slate-200">{params.scaleX.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="1.8"
                    step="0.05"
                    value={params.scaleX}
                    onChange={(e) => handleApplyEdits({ scaleX: Number(e.target.value) })}
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="space-y-1 text-slate-400">
                  <div className="flex justify-between">
                    <span>Height / Scale Y</span>
                    <span className="font-mono text-slate-200">{params.scaleY.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="1.8"
                    step="0.05"
                    value={params.scaleY}
                    onChange={(e) => handleApplyEdits({ scaleY: Number(e.target.value) })}
                    className="w-full accent-sky-500"
                  />
                </label>
                <label className="space-y-1 text-slate-400">
                  <div className="flex justify-between">
                    <span>Depth / Scale Z</span>
                    <span className="font-mono text-slate-200">{params.scaleZ.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="1.8"
                    step="0.05"
                    value={params.scaleZ}
                    onChange={(e) => handleApplyEdits({ scaleZ: Number(e.target.value) })}
                    className="w-full accent-sky-500"
                  />
                </label>
                <div className="col-span-2 flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => handleApplyEdits({ pedestal: !params.pedestal })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                      params.pedestal ? "border-sky-500 bg-sky-600/20 text-sky-200" : "border-slate-700 bg-[#060913] text-slate-300"
                    }`}
                  >
                    {params.pedestal ? "− Pedestal" : "+ Pedestal"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyEdits({ haloRing: !params.haloRing })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                      params.haloRing ? "border-sky-500 bg-sky-600/20 text-sky-200" : "border-slate-700 bg-[#060913] text-slate-300"
                    }`}
                  >
                    {params.haloRing ? "− Halo Ring" : "+ Halo Ring"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyEdits({ modularWings: !params.modularWings })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                      params.modularWings ? "border-sky-500 bg-sky-600/20 text-sky-200" : "border-slate-700 bg-[#060913] text-slate-300"
                    }`}
                  >
                    {params.modularWings ? "− Wings" : "+ Wings"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyEdits({ modularArmor: !params.modularArmor })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                      params.modularArmor ? "border-sky-500 bg-sky-600/20 text-sky-200" : "border-slate-700 bg-[#060913] text-slate-300"
                    }`}
                  >
                    {params.modularArmor ? "− Armor" : "+ Armor"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyEdits({ modularCore: !params.modularCore })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                      params.modularCore ? "border-sky-500 bg-sky-600/20 text-sky-200" : "border-slate-700 bg-[#060913] text-slate-300"
                    }`}
                  >
                    {params.modularCore ? "− Energy Core" : "+ Energy Core"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyEdits({ modularBlades: !params.modularBlades })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                      params.modularBlades ? "border-sky-500 bg-sky-600/20 text-sky-200" : "border-slate-700 bg-[#060913] text-slate-300"
                    }`}
                  >
                    {params.modularBlades ? "− Energy Blades" : "+ Energy Blades"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyEdits({ modularPod: !params.modularPod })}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] cursor-pointer ${
                      params.modularPod ? "border-sky-500 bg-sky-600/20 text-sky-200" : "border-slate-700 bg-[#060913] text-slate-300"
                    }`}
                  >
                    {params.modularPod ? "− Companion Pod" : "+ Companion Pod"}
                  </button>
                  <input
                    ref={texInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadTexture}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => texInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#060913] px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-sky-500 cursor-pointer"
                  >
                    <ImagePlus className="h-3 w-3 text-sky-400" />
                    <span>Texture Map</span>
                  </button>
                  {params.referenceTextureDataUrl && (
                    <button
                      type="button"
                      onClick={() => handleApplyEdits({ referenceTextureDataUrl: undefined })}
                      className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-white cursor-pointer"
                      aria-label="Clear reference texture"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {dockTab === "lighting" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="text-slate-400 font-medium">Lighting Rig</div>
                <div className="flex flex-wrap gap-1.5">
                  {(["studio", "sunset", "neon", "daylight"] as const).map((lp) => (
                    <button
                      key={lp}
                      type="button"
                      onClick={() => setLightingPreset(lp)}
                      className={`rounded-lg border px-3 py-1.5 capitalize cursor-pointer ${
                        lightingPreset === lp
                          ? "border-sky-500 bg-sky-600/20 text-sky-200"
                          : "border-slate-800 bg-[#060913] text-slate-300"
                      }`}
                    >
                      {lp}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-slate-400 font-medium">Stage Backdrop</div>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(BG_MAP) as BackgroundPreset[]).map((bp) => (
                    <button
                      key={bp}
                      type="button"
                      onClick={() => setBgPreset(bp)}
                      className={`rounded-lg border px-3 py-1.5 cursor-pointer ${
                        bgPreset === bp
                          ? "border-sky-500 bg-sky-600/20 text-sky-200"
                          : "border-slate-800 bg-[#060913] text-slate-300"
                      }`}
                    >
                      {BG_MAP[bp].label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {dockTab === "export" && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-2">
                {(["glb", "gltf", "obj", "stl"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    disabled={!!exportBusy}
                    onClick={() => void handleExport(fmt, false)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#060913] px-3.5 py-2 font-semibold text-slate-100 hover:border-sky-500 hover:bg-sky-600/20 disabled:opacity-45 cursor-pointer"
                  >
                    {exportBusy === fmt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 text-sky-400" />}
                    <span>Export .{fmt.toUpperCase()}</span>
                  </button>
                ))}
                <button
                  type="button"
                  disabled={!!exportBusy}
                  onClick={() => void handleExport("glb", true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 font-semibold text-white hover:bg-sky-500 disabled:opacity-45 cursor-pointer"
                >
                  {exportBusy === "save" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  <span>Save GLB to Library</span>
                </button>
              </div>
              {stats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-slate-800 bg-[#060913] p-2.5 font-mono text-[11px] text-slate-300">
                  <div>Meshes: {stats.meshCount}</div>
                  <div>Triangles: {stats.triangles.toLocaleString()}</div>
                  <div>Materials: {stats.materialCount}</div>
                  <div>Textures: {stats.textureCount}</div>
                  <div>Animations: {stats.animationCount}</div>
                  <div className="col-span-2 sm:col-span-3">
                    Size: {stats.boundingSize.x} × {stats.boundingSize.y} × {stats.boundingSize.z} m
                  </div>
                </div>
              )}
              <p className="text-[11px] text-slate-400">
                GLB/GLTF exports preserve real geometry, PBR materials, embedded textures, and keyframe animations. OBJ and STL export genuine mesh geometry. FBX export is not supported natively in the browser; export GLB and convert via Blender if FBX is needed.
              </p>
            </div>
          )}

          {dockTab === "library" && (
            <div className="space-y-2 text-xs max-h-56 overflow-y-auto">
              {savedAssets.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#060913] p-4 text-center text-slate-500">
                  Saved 3D assets (.glb / .gltf / .obj / .stl) persist on disk across restarts.
                </div>
              ) : (
                savedAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#060913] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">{asset.title}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        .{asset.format.toUpperCase()} · {formatBytes(asset.sizeBytes)} ·{" "}
                        {asset.isProceduralFallback ? "Local PBR" : asset.providerUsed}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(asset.format === "glb" || asset.format === "gltf") && (
                        <button
                          type="button"
                          onClick={() =>
                            void loadGlbFromUrl(
                              asset.fileUrl,
                              asset.title,
                              asset.providerUsed,
                              asset.modelUsed,
                              asset.isProceduralFallback
                            )
                          }
                          className="rounded-lg border border-sky-500/50 bg-sky-600/20 px-2 py-1 text-[11px] text-sky-200 hover:bg-sky-600 hover:text-white cursor-pointer"
                        >
                          Open
                        </button>
                      )}
                      <a
                        href={asset.fileUrl}
                        download={`${asset.id}.${asset.format}`}
                        className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800"
                      >
                        Download
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAsset(asset.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-950/60 hover:text-rose-300 cursor-pointer"
                        aria-label="Delete saved 3D asset"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
