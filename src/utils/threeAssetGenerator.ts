import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { getAuthHeaders } from "./apiClient";

export type ThreeArchetypeId =
  | "eagle"
  | "dragon"
  | "character"
  | "robot"
  | "car"
  | "spaceship"
  | "chair"
  | "table"
  | "building"
  | "sword"
  | "tree"
  | "lamp"
  | "crystal"
  | "angel-hologram"
  | "image-relief";

export type MaterialPresetId =
  | "auto"
  | "metallic-blue"
  | "brushed-gold"
  | "chrome"
  | "carbon"
  | "glass"
  | "obsidian"
  | "wood"
  | "clay"
  | "cyber-neon"
  | "bronze";

export type ThreeExportFormat = "glb" | "gltf" | "obj" | "stl";

export interface ThreeAssetParams {
  archetype: ThreeArchetypeId;
  prompt?: string;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  wingSpan: number; // multiplier for wings/limbs/width accent
  detailLevel: "standard" | "high";
  materialPreset: MaterialPresetId;
  colorHex: string;
  roughness: number;
  metalness: number;
  pedestal: boolean;
  haloRing: boolean;
  emissiveTrim: boolean;
  sourceImageDataUrl?: string;
  normalMapDataUrl?: string;
  referenceTextureDataUrl?: string;
}

export interface ThreeAssetStats {
  vertices: number;
  triangles: number;
  meshCount: number;
  materialCount: number;
  textureCount: number;
  animationCount: number;
  partNames: string[];
  boundingSize: { x: number; y: number; z: number };
}

export interface BuiltThreeAsset {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
  stats: ThreeAssetStats;
  archetype: ThreeArchetypeId;
  title: string;
}

export const THREE_ARCHETYPES: Array<{ id: ThreeArchetypeId; label: string; category: string }> = [
  { id: "eagle", label: "Eagle", category: "Creature" },
  { id: "dragon", label: "Dragon", category: "Creature" },
  { id: "character", label: "Character", category: "Humanoid" },
  { id: "robot", label: "Cyber Mech", category: "Humanoid" },
  { id: "car", label: "Supercar", category: "Vehicle" },
  { id: "spaceship", label: "Starship", category: "Vehicle" },
  { id: "chair", label: "Lounge Chair", category: "Furniture" },
  { id: "table", label: "Modern Table", category: "Furniture" },
  { id: "building", label: "Skyscraper", category: "Architecture" },
  { id: "sword", label: "Ornate Sword", category: "Prop" },
  { id: "tree", label: "Stylized Tree", category: "Nature" },
  { id: "lamp", label: "Designer Lamp", category: "Product" },
  { id: "crystal", label: "Relic Crystal", category: "Artifact" },
  { id: "angel-hologram", label: "Celestial Angel", category: "Hologram" },
  { id: "image-relief", label: "Image Relief", category: "Image-to-3D" },
];

export const MATERIAL_PRESETS: Array<{
  id: MaterialPresetId;
  label: string;
  color: string;
  roughness: number;
  metalness: number;
  clearcoat?: number;
  transmission?: number;
  emissive?: string;
  emissiveIntensity?: number;
  textureKind?: "feather" | "brushed" | "carbon" | "wood" | "stone" | "cyber";
}> = [
  { id: "auto", label: "Auto PBR", color: "#64748b", roughness: 0.48, metalness: 0.2 },
  {
    id: "metallic-blue",
    label: "Metallic Blue",
    color: "#1d4ed8",
    roughness: 0.24,
    metalness: 0.88,
    clearcoat: 0.7,
    textureKind: "brushed",
  },
  {
    id: "brushed-gold",
    label: "Brushed Gold",
    color: "#d4af37",
    roughness: 0.28,
    metalness: 0.96,
    textureKind: "brushed",
  },
  {
    id: "chrome",
    label: "Mirror Chrome",
    color: "#e2e8f0",
    roughness: 0.08,
    metalness: 1.0,
  },
  {
    id: "carbon",
    label: "Carbon Fiber",
    color: "#1f2937",
    roughness: 0.34,
    metalness: 0.45,
    clearcoat: 0.65,
    textureKind: "carbon",
  },
  {
    id: "glass",
    label: "Sapphire Glass",
    color: "#7dd3fc",
    roughness: 0.08,
    metalness: 0.05,
    transmission: 0.72,
    clearcoat: 1.0,
  },
  {
    id: "obsidian",
    label: "Obsidian",
    color: "#111827",
    roughness: 0.2,
    metalness: 0.35,
    clearcoat: 0.8,
    textureKind: "stone",
  },
  {
    id: "wood",
    label: "Walnut Wood",
    color: "#7c4a2d",
    roughness: 0.66,
    metalness: 0.02,
    textureKind: "wood",
  },
  {
    id: "clay",
    label: "Sculpt Clay",
    color: "#c8bdb0",
    roughness: 0.86,
    metalness: 0.0,
    textureKind: "stone",
  },
  {
    id: "cyber-neon",
    label: "Cyber Neon",
    color: "#0f172a",
    roughness: 0.22,
    metalness: 0.75,
    emissive: "#06b6d4",
    emissiveIntensity: 0.85,
    textureKind: "cyber",
  },
  {
    id: "bronze",
    label: "Cast Bronze",
    color: "#b45309",
    roughness: 0.38,
    metalness: 0.86,
    textureKind: "brushed",
  },
];

export const DEFAULT_THREE_PARAMS: ThreeAssetParams = {
  archetype: "eagle",
  prompt: "Create a realistic 3D eagle with detailed feathers and spread wings.",
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  wingSpan: 1,
  detailLevel: "high",
  materialPreset: "auto",
  colorHex: "#5c4033",
  roughness: 0.55,
  metalness: 0.15,
  pedestal: false,
  haloRing: false,
  emissiveTrim: true,
};

export function normalizeArchetype(input?: string): ThreeArchetypeId {
  const valid = new Set<string>(THREE_ARCHETYPES.map((a) => a.id));
  if (input && valid.has(input)) return input as ThreeArchetypeId;
  return "eagle";
}

function canUseCanvas(): boolean {
  return typeof document !== "undefined" && typeof document.createElement === "function";
}

function makeCanvasTexture(
  kind: "feather" | "brushed" | "carbon" | "wood" | "stone" | "cyber",
  baseHex: string,
  bump = false
): THREE.CanvasTexture | null {
  if (!canUseCanvas()) return null;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const baseColor = new THREE.Color(baseHex);
  const r = Math.round(baseColor.r * 255);
  const g = Math.round(baseColor.g * 255);
  const b = Math.round(baseColor.b * 255);

  if (bump) {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, size, size);
  } else {
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, size, size);
  }

  if (kind === "feather") {
    for (let y = 0; y < size; y += 10) {
      ctx.strokeStyle = bump
        ? `rgba(220,220,220,0.45)`
        : `rgba(${Math.min(255, r + 35)},${Math.min(255, g + 28)},${Math.min(255, b + 20)},0.42)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 16) {
        ctx.lineTo(x, y + Math.sin(x * 0.08 + y * 0.2) * 3.5);
      }
      ctx.stroke();

      ctx.strokeStyle = bump
        ? "rgba(40,40,40,0.35)"
        : `rgba(${Math.max(0, r - 38)},${Math.max(0, g - 30)},${Math.max(0, b - 24)},0.38)`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, y + 4);
      ctx.lineTo(size, y + 6);
      ctx.stroke();
    }
    // Central rachis shaft
    ctx.strokeStyle = bump ? "#efefef" : `rgba(${Math.min(255, r + 60)},${Math.min(255, g + 50)},${Math.min(255, b + 35)},0.6)`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.stroke();
  } else if (kind === "brushed") {
    for (let y = 0; y < size; y += 2) {
      const delta = Math.sin(y * 12.9898) * 18;
      if (bump) {
        const v = Math.max(0, Math.min(255, Math.round(128 + delta * 1.4)));
        ctx.fillStyle = `rgb(${v},${v},${v})`;
      } else {
        ctx.fillStyle = `rgba(${delta > 0 ? 255 : 0},${delta > 0 ? 255 : 0},${delta > 0 ? 255 : 0},${Math.abs(delta) / 160})`;
      }
      ctx.fillRect(0, y, size, 1.5);
    }
  } else if (kind === "carbon") {
    const cell = 16;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const alt = ((x + y) / cell) % 2 === 0;
        if (bump) {
          ctx.fillStyle = alt ? "#c8c8c8" : "#585858";
        } else {
          ctx.fillStyle = alt ? "#1f2937" : "#0b1120";
        }
        ctx.fillRect(x, y, cell, cell);
        ctx.fillStyle = alt ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.03)";
        ctx.fillRect(x + 2, y + 2, cell - 4, cell / 2 - 2);
      }
    }
  } else if (kind === "wood") {
    for (let y = 0; y < size; y += 3) {
      const wave = Math.sin(y * 0.06) * 8;
      ctx.strokeStyle = bump
        ? `rgba(${y % 6 === 0 ? 180 : 90},${y % 6 === 0 ? 180 : 90},${y % 6 === 0 ? 180 : 90},0.4)`
        : `rgba(${Math.max(0, r - 35)},${Math.max(0, g - 25)},${Math.max(0, b - 18)},0.45)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 12) {
        ctx.lineTo(x, y + Math.sin(x * 0.04 + wave) * 2.5);
      }
      ctx.stroke();
    }
  } else if (kind === "stone") {
    for (let i = 0; i < 420; i++) {
      const sx = (i * 73) % size;
      const sy = (i * 137) % size;
      const rad = 2 + (i % 6);
      const bright = i % 2 === 0;
      ctx.fillStyle = bump
        ? bright
          ? "rgba(210,210,210,0.16)"
          : "rgba(50,50,50,0.16)"
        : bright
        ? "rgba(255,255,255,0.06)"
        : "rgba(0,0,0,0.08)";
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === "cyber") {
    ctx.strokeStyle = bump ? "#d0d0d0" : "rgba(6,182,212,0.5)";
    ctx.lineWidth = 2;
    const step = 32;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = bump ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeMat(opts: {
  color: string;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  transmission?: number;
  emissive?: string;
  emissiveIntensity?: number;
  textureKind?: "feather" | "brushed" | "carbon" | "wood" | "stone" | "cyber";
  doubleSide?: boolean;
  role?: "primary" | "secondary" | "accent" | "trim" | "glass";
}): THREE.MeshPhysicalMaterial {
  const map = opts.textureKind ? makeCanvasTexture(opts.textureKind, opts.color, false) : null;
  const bumpMap = opts.textureKind ? makeCanvasTexture(opts.textureKind, opts.color, true) : null;
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(opts.color),
    roughness: opts.roughness ?? 0.5,
    metalness: opts.metalness ?? 0.15,
    clearcoat: opts.clearcoat ?? 0,
    clearcoatRoughness: 0.25,
    transmission: opts.transmission ?? 0,
    thickness: opts.transmission ? 0.6 : 0,
    ior: 1.48,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    ...(map ? { map } : {}),
    ...(bumpMap ? { bumpMap, bumpScale: 0.02 } : {}),
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  mat.userData.role = opts.role ?? "primary";
  mat.userData.originalColor = opts.color;
  return mat;
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  name: string,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createFeatherGeometry(length: number, width: number, curve = 0.08): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(width * 0.55, length * 0.35, width * 0.28, length * 0.85);
  shape.quadraticCurveTo(0, length * 1.05, -width * 0.28, length * 0.85);
  shape.quadraticCurveTo(-width * 0.55, length * 0.35, 0, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.012, width * 0.07),
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Slight camber along length for organic feather arc
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y / Math.max(0.001, length);
    pos.setZ(i, pos.getZ(i) - Math.sin(t * Math.PI) * curve * length);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildEagle(detail: "standard" | "high", wingSpanMul: number): {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
} {
  const g = new THREE.Group();
  g.name = "Eagle_Root";

  const bodyBrown = makeMat({ color: "#4e3423", roughness: 0.68, metalness: 0.06, textureKind: "feather", role: "primary" });
  const darkFeather = makeMat({ color: "#2d1d14", roughness: 0.62, metalness: 0.1, textureKind: "feather", role: "secondary" });
  const headWhite = makeMat({ color: "#f1efe9", roughness: 0.58, metalness: 0.04, textureKind: "feather", role: "accent" });
  const beakGold = makeMat({ color: "#e5a922", roughness: 0.32, metalness: 0.35, clearcoat: 0.4, role: "trim" });
  const eyeDark = makeMat({ color: "#0b0d12", roughness: 0.08, metalness: 0.25, clearcoat: 1.0, role: "glass" });
  const talonMat = makeMat({ color: "#c98b18", roughness: 0.4, metalness: 0.2, role: "trim" });
  const seg = detail === "high" ? 28 : 16;

  // Sculpted torso (tilted gracefully forward)
  const torso = new THREE.SphereGeometry(0.62, seg, seg);
  addMesh(g, torso, bodyBrown, "Eagle_Torso", [0, 1.35, 0], [0.42, 0, 0], [0.85, 1.45, 0.92]);
  // Chest keel / breast feathers
  addMesh(g, new THREE.SphereGeometry(0.5, seg, seg), darkFeather, "Eagle_Breast", [0, 1.38, 0.26], [0.3, 0, 0], [0.82, 1.1, 0.72]);
  // Layered white neck ruff (bald eagle signature)
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const fGeo = createFeatherGeometry(0.46, 0.22, 0.1);
    addMesh(
      g,
      fGeo,
      headWhite,
      `Eagle_NeckRuff_${i}`,
      [Math.sin(ang) * 0.28, 1.72, 0.35 + Math.cos(ang) * 0.22],
      [Math.PI - 0.5, ang, 0]
    );
  }
  // Head
  const headGroup = new THREE.Group();
  headGroup.name = "Eagle_Head";
  headGroup.position.set(0, 2.08, 0.58);
  g.add(headGroup);
  addMesh(headGroup, new THREE.SphereGeometry(0.32, seg, seg), headWhite, "Eagle_Skull", [0, 0, 0], [0.15, 0, 0], [0.92, 0.95, 1.25]);
  // Brow ridges
  addMesh(headGroup, new THREE.BoxGeometry(0.18, 0.055, 0.22), headWhite, "Eagle_Brow_L", [-0.18, 0.11, 0.2], [0.1, 0.25, -0.22]);
  addMesh(headGroup, new THREE.BoxGeometry(0.18, 0.055, 0.22), headWhite, "Eagle_Brow_R", [0.18, 0.11, 0.2], [0.1, -0.25, 0.22]);
  // Eyes + golden iris ring
  addMesh(headGroup, new THREE.SphereGeometry(0.065, 14, 14), beakGold, "Eagle_Iris_L", [-0.2, 0.04, 0.24]);
  addMesh(headGroup, new THREE.SphereGeometry(0.045, 12, 12), eyeDark, "Eagle_Pupil_L", [-0.22, 0.04, 0.27]);
  addMesh(headGroup, new THREE.SphereGeometry(0.065, 14, 14), beakGold, "Eagle_Iris_R", [0.2, 0.04, 0.24]);
  addMesh(headGroup, new THREE.SphereGeometry(0.045, 12, 12), eyeDark, "Eagle_Pupil_R", [0.22, 0.04, 0.27]);
  // Hooked beak (upper + tip + lower jaw)
  addMesh(headGroup, new THREE.ConeGeometry(0.14, 0.44, 12), beakGold, "Eagle_Beak_Upper", [0, -0.02, 0.45], [Math.PI / 2 + 0.18, 0, 0], [0.78, 1, 1]);
  addMesh(headGroup, new THREE.ConeGeometry(0.065, 0.22, 10), beakGold, "Eagle_Beak_Hook", [0, -0.11, 0.64], [Math.PI - 0.15, 0, 0]);
  addMesh(headGroup, new THREE.ConeGeometry(0.1, 0.28, 10), talonMat, "Eagle_Beak_Lower", [0, -0.1, 0.36], [Math.PI / 2 + 0.04, 0, 0], [0.72, 1, 0.8]);

  // Tail fan (white feathers)
  const tailGroup = new THREE.Group();
  tailGroup.name = "Eagle_Tail";
  tailGroup.position.set(0, 0.92, -0.68);
  tailGroup.rotation.set(-0.62, 0, 0);
  g.add(tailGroup);
  const tailCount = detail === "high" ? 9 : 7;
  for (let i = 0; i < tailCount; i++) {
    const t = (i / (tailCount - 1)) - 0.5;
    const fGeo = createFeatherGeometry(1.15 - Math.abs(t) * 0.28, 0.24, 0.06);
    addMesh(
      tailGroup,
      fGeo,
      headWhite,
      `Eagle_TailFeather_${i}`,
      [t * 0.42, 0, Math.abs(t) * 0.04],
      [-Math.PI / 2, 0, -t * 1.15]
    );
  }

  // Spread Articulated Wings with layered covert, secondary & primary feathers
  const wingPivots: THREE.Group[] = [];
  const primaryCount = detail === "high" ? 10 : 7;
  const secondaryCount = detail === "high" ? 8 : 5;
  ([-1, 1] as const).forEach((side) => {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? "Eagle_Wing_Left" : "Eagle_Wing_Right";
    pivot.position.set(side * 0.42, 1.62, 0.16);
    pivot.scale.set(wingSpanMul, 1, 1);
    g.add(pivot);
    wingPivots.push(pivot);

    // Muscular wing arm & forearm leading edge
    addMesh(pivot, new THREE.CylinderGeometry(0.18, 0.12, 1.55, 12), bodyBrown, `Eagle_WingArm_${side}`, [side * 0.72, 0.18, -0.05], [0, -side * 0.16, side * (Math.PI / 2 - 0.22)], [1, 1, 0.55]);
    addMesh(pivot, new THREE.CylinderGeometry(0.13, 0.075, 1.65, 12), darkFeather, `Eagle_WingForearm_${side}`, [side * 2.1, 0.34, -0.22], [0, -side * 0.32, side * (Math.PI / 2 + 0.08)], [1, 1, 0.45]);
    // Wing membrane / shoulder covert
    addMesh(pivot, new THREE.BoxGeometry(1.5, 0.11, 0.78), bodyBrown, `Eagle_CovertInner_${side}`, [side * 0.8, 0.1, -0.35], [0.12, -side * 0.12, side * 0.18]);
    addMesh(pivot, new THREE.BoxGeometry(1.4, 0.09, 0.62), darkFeather, `Eagle_CovertOuter_${side}`, [side * 2.05, 0.26, -0.45], [0.12, -side * 0.26, -side * 0.06]);

    // Secondary feathers
    for (let i = 0; i < secondaryCount; i++) {
      const f = i / Math.max(1, secondaryCount - 1);
      const x = side * (0.35 + f * 1.35);
      const len = 0.95 + Math.sin(f * Math.PI * 0.8) * 0.35;
      addMesh(
        pivot,
        createFeatherGeometry(len, 0.26, 0.09),
        darkFeather,
        `Eagle_Secondary_${side}_${i}`,
        [x, 0.08 + f * 0.16, -0.42 - f * 0.08],
        [-Math.PI / 2 + 0.18, 0, side * (0.08 + f * 0.25)]
      );
    }

    // Swept Primary flight feathers (splayed wingtips)
    for (let i = 0; i < primaryCount; i++) {
      const f = i / Math.max(1, primaryCount - 1);
      const x = side * (1.75 + f * 1.15);
      const len = 1.05 + (1 - Math.abs(f - 0.55)) * 0.55;
      addMesh(
        pivot,
        createFeatherGeometry(len, 0.19, 0.12),
        i > primaryCount - 4 ? darkFeather : bodyBrown,
        `Eagle_Primary_${side}_${i}`,
        [x, 0.28 + Math.sin(f * Math.PI) * 0.14, -0.35 - (1 - f) * 0.2],
        [-Math.PI / 2 + 0.14 + f * 0.28, side * f * 0.25, side * (0.28 + f * 1.05)]
      );
    }
  });

  // Legs & curved talons
  ([-1, 1] as const).forEach((side) => {
    addMesh(g, new THREE.CylinderGeometry(0.11, 0.065, 0.55, 10), bodyBrown, `Eagle_Thigh_${side}`, [side * 0.28, 0.72, -0.1], [0.5, 0, 0]);
    addMesh(g, new THREE.CylinderGeometry(0.055, 0.045, 0.42, 10), talonMat, `Eagle_Shin_${side}`, [side * 0.28, 0.36, -0.22], [0.35, 0, 0]);
    for (let t = -1; t <= 1; t++) {
      addMesh(g, new THREE.ConeGeometry(0.032, 0.22, 8), eyeDark, `Eagle_Talon_${side}_${t}`, [side * 0.28 + t * 0.065, 0.16, -0.14 + Math.abs(t) * -0.04], [Math.PI * 0.65, t * 0.25, 0]);
    }
  });

  // Wing flap + soaring glide AnimationClip
  const times = [0, 0.5, 1.0, 1.5, 2.0];
  const tracks: THREE.KeyframeTrack[] = [];
  wingPivots.forEach((wp, idx) => {
    const sign = idx === 0 ? -1 : 1;
    const qNeutral = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
    const qUp = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, 0, sign * 0.32));
    const qDown = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0, -sign * 0.28));
    tracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${wp.name}.quaternion`,
        times,
        [...qNeutral.toArray(), ...qUp.toArray(), ...qNeutral.toArray(), ...qDown.toArray(), ...qNeutral.toArray()]
      )
    );
  });
  tracks.push(
    new THREE.VectorKeyframeTrack(
      "Eagle_Root.position",
      times,
      [0, 0, 0, 0, 0.18, 0, 0, 0.04, 0, 0, -0.06, 0, 0, 0, 0]
    )
  );
  const clip = new THREE.AnimationClip("SoarAndFlap", 2.0, tracks);

  return { group: g, animations: [clip] };
}

function buildDragon(detail: "standard" | "high", wingSpanMul: number): {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
} {
  const g = new THREE.Group();
  g.name = "Dragon_Root";
  const seg = detail === "high" ? 24 : 14;
  const scales = makeMat({ color: "#7f1d1d", roughness: 0.42, metalness: 0.28, clearcoat: 0.5, textureKind: "stone", role: "primary" });
  const underbelly = makeMat({ color: "#d97706", roughness: 0.55, metalness: 0.2, textureKind: "brushed", role: "accent" });
  const hornMat = makeMat({ color: "#1f2937", roughness: 0.35, metalness: 0.4, role: "trim" });
  const wingMem = makeMat({ color: "#991b1b", roughness: 0.55, metalness: 0.12, doubleSide: true, role: "secondary" });
  const glowEye = makeMat({ color: "#fef08a", emissive: "#f59e0b", emissiveIntensity: 1.4, roughness: 0.1, role: "trim" });

  // Torso & chest
  addMesh(g, new THREE.SphereGeometry(0.68, seg, seg), scales, "Dragon_Torso", [0, 1.35, 0], [0.22, 0, 0], [0.85, 0.8, 1.55]);
  addMesh(g, new THREE.SphereGeometry(0.54, seg, seg), underbelly, "Dragon_Belly", [0, 1.18, 0.22], [0.2, 0, 0], [0.7, 0.55, 1.3]);
  // Neck & head
  addMesh(g, new THREE.CylinderGeometry(0.28, 0.42, 1.25, 12), scales, "Dragon_Neck", [0, 2.05, 0.92], [0.58, 0, 0]);
  addMesh(g, new THREE.BoxGeometry(0.52, 0.38, 0.82), scales, "Dragon_Head", [0, 2.55, 1.48], [0.1, 0, 0]);
  addMesh(g, new THREE.ConeGeometry(0.24, 0.65, 8), scales, "Dragon_Snout", [0, 2.52, 2.02], [Math.PI / 2, 0, 0]);
  addMesh(g, new THREE.SphereGeometry(0.06, 10, 10), glowEye, "Dragon_Eye_L", [-0.21, 2.63, 1.72]);
  addMesh(g, new THREE.SphereGeometry(0.06, 10, 10), glowEye, "Dragon_Eye_R", [0.21, 2.63, 1.72]);
  // Curved horns
  ([-1, 1] as const).forEach((s) => {
    addMesh(g, new THREE.ConeGeometry(0.08, 0.62, 8), hornMat, `Dragon_Horn_${s}`, [s * 0.2, 2.9, 1.16], [-0.85, 0, -s * 0.24]);
  });
  // Dorsal spines
  for (let i = 0; i < 6; i++) {
    addMesh(g, new THREE.ConeGeometry(0.08, 0.36 - i * 0.03, 6), hornMat, `Dragon_Spine_${i}`, [0, 1.98 - i * 0.14, 0.55 - i * 0.32], [-0.45, 0, 0]);
  }
  // Curved tail with spade tip
  addMesh(g, new THREE.CylinderGeometry(0.14, 0.38, 2.1, 12), scales, "Dragon_Tail", [0, 0.88, -1.65], [-1.18, 0, 0]);
  addMesh(g, new THREE.ConeGeometry(0.24, 0.55, 4), hornMat, "Dragon_TailSpade", [0, 0.56, -2.75], [-Math.PI / 2, Math.PI / 4, 0], [1, 1, 0.35]);
  // Four legs
  [
    [-0.52, 0.55, 0.65],
    [0.52, 0.55, 0.65],
    [-0.54, 0.52, -0.58],
    [0.54, 0.52, -0.58],
  ].forEach(([lx, ly, lz], i) => {
    addMesh(g, new THREE.CylinderGeometry(0.18, 0.13, 1.05, 10), scales, `Dragon_Leg_${i}`, [lx, ly, lz], [lz > 0 ? 0.18 : -0.18, 0, 0]);
    addMesh(g, new THREE.BoxGeometry(0.28, 0.14, 0.38), hornMat, `Dragon_Claw_${i}`, [lx, 0.08, lz + 0.08]);
  });
  // Bat wings
  const wingPivots: THREE.Group[] = [];
  ([-1, 1] as const).forEach((s) => {
    const wp = new THREE.Group();
    wp.name = s < 0 ? "Dragon_Wing_Left" : "Dragon_Wing_Right";
    wp.position.set(s * 0.45, 1.72, 0.25);
    wp.scale.set(wingSpanMul, 1, 1);
    g.add(wp);
    wingPivots.push(wp);
    addMesh(wp, new THREE.CylinderGeometry(0.1, 0.06, 2.3, 8), hornMat, `Dragon_WingBone_${s}`, [s * 1.0, 0.65, -0.25], [-0.15, -s * 0.2, s * 1.02]);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(s * 1.95, 1.15);
    shape.lineTo(s * 2.35, -0.35);
    shape.quadraticCurveTo(s * 1.5, -0.1, s * 1.25, -0.82);
    shape.quadraticCurveTo(s * 0.65, -0.35, 0, -0.78);
    shape.closePath();
    addMesh(wp, new THREE.ShapeGeometry(shape), wingMem, `Dragon_Membrane_${s}`, [0, 0, -0.12]);
  });

  const times = [0, 0.6, 1.2];
  const tracks: THREE.KeyframeTrack[] = wingPivots.map((wp, idx) => {
    const sign = idx === 0 ? -1 : 1;
    const qA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, sign * 0.12));
    const qB = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -sign * 0.28));
    return new THREE.QuaternionKeyframeTrack(`${wp.name}.quaternion`, times, [...qA.toArray(), ...qB.toArray(), ...qA.toArray()]);
  });
  return { group: g, animations: [new THREE.AnimationClip("DragonWingBeat", 1.2, tracks)] };
}

function buildCharacter(detail: "standard" | "high"): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Character_Root";
  const seg = detail === "high" ? 24 : 14;
  const armor = makeMat({ color: "#334155", roughness: 0.34, metalness: 0.72, clearcoat: 0.4, textureKind: "brushed", role: "primary" });
  const suit = makeMat({ color: "#0f172a", roughness: 0.62, metalness: 0.22, textureKind: "carbon", role: "secondary" });
  const visor = makeMat({ color: "#38bdf8", emissive: "#0ea5e9", emissiveIntensity: 1.2, roughness: 0.1, metalness: 0.8, role: "trim" });
  const trim = makeMat({ color: "#94a3b8", roughness: 0.28, metalness: 0.88, role: "accent" });

  // Head + visor helm
  addMesh(g, new THREE.SphereGeometry(0.28, seg, seg), armor, "Char_Helmet", [0, 2.52, 0], [0, 0, 0], [0.95, 1.08, 1.02]);
  addMesh(g, new THREE.BoxGeometry(0.4, 0.11, 0.22), visor, "Char_Visor", [0, 2.54, 0.2]);
  addMesh(g, new THREE.CylinderGeometry(0.11, 0.13, 0.22, 12), suit, "Char_Neck", [0, 2.22, 0]);
  // Torso & chest plate
  const upper = new THREE.Group();
  upper.name = "Character_Upper";
  upper.position.set(0, 1.45, 0);
  g.add(upper);
  addMesh(upper, new THREE.BoxGeometry(0.76, 0.78, 0.42), armor, "Char_Chest", [0, 0.35, 0]);
  addMesh(upper, new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16), visor, "Char_Core", [0, 0.42, 0.2], [Math.PI / 2, 0, 0]);
  addMesh(upper, new THREE.BoxGeometry(0.56, 0.3, 0.34), suit, "Char_Waist", [0, -0.15, 0]);
  // Pauldrons & arms
  ([-1, 1] as const).forEach((s) => {
    addMesh(upper, new THREE.SphereGeometry(0.22, seg, seg), armor, `Char_Pauldron_${s}`, [s * 0.54, 0.62, 0], [0, 0, 0], [1, 0.8, 1]);
    addMesh(upper, new THREE.CylinderGeometry(0.11, 0.09, 0.62, 12), suit, `Char_UpperArm_${s}`, [s * 0.56, 0.26, 0], [0, 0, s * 0.1]);
    addMesh(upper, new THREE.CylinderGeometry(0.105, 0.085, 0.54, 12), armor, `Char_Forearm_${s}`, [s * 0.62, -0.26, 0.06], [-0.25, 0, 0]);
    addMesh(upper, new THREE.SphereGeometry(0.09, 10, 10), trim, `Char_Hand_${s}`, [s * 0.62, -0.54, 0.13]);
  });
  // Pelvis, legs, boots
  addMesh(g, new THREE.BoxGeometry(0.62, 0.26, 0.36), armor, "Char_Pelvis", [0, 1.16, 0]);
  ([-1, 1] as const).forEach((s) => {
    addMesh(g, new THREE.CylinderGeometry(0.15, 0.12, 0.62, 12), suit, `Char_Thigh_${s}`, [s * 0.2, 0.8, 0]);
    addMesh(g, new THREE.CylinderGeometry(0.13, 0.1, 0.58, 12), armor, `Char_Shin_${s}`, [s * 0.2, 0.32, 0]);
    addMesh(g, new THREE.BoxGeometry(0.22, 0.14, 0.42), armor, `Char_Boot_${s}`, [s * 0.2, 0.07, 0.09]);
  });

  const clip = new THREE.AnimationClip("HeroIdle", 2.4, [
    new THREE.VectorKeyframeTrack("Character_Upper.position", [0, 1.2, 2.4], [0, 1.45, 0, 0, 1.5, 0, 0, 1.45, 0]),
  ]);
  return { group: g, animations: [clip] };
}

function buildRobot(detail: "standard" | "high"): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Robot_Root";
  const seg = detail === "high" ? 20 : 12;
  const chassis = makeMat({ color: "#475569", roughness: 0.3, metalness: 0.85, textureKind: "brushed", role: "primary" });
  const darkJoint = makeMat({ color: "#1e293b", roughness: 0.45, metalness: 0.65, textureKind: "carbon", role: "secondary" });
  const optic = makeMat({ color: "#22d3ee", emissive: "#06b6d4", emissiveIntensity: 1.4, roughness: 0.12, role: "trim" });

  const head = new THREE.Group();
  head.name = "Robot_Head";
  head.position.set(0, 2.42, 0);
  g.add(head);
  addMesh(head, new THREE.BoxGeometry(0.56, 0.38, 0.48), chassis, "Robot_Skull");
  addMesh(head, new THREE.BoxGeometry(0.42, 0.12, 0.1), optic, "Robot_EyeBand", [0, 0.02, 0.22]);
  addMesh(head, new THREE.CylinderGeometry(0.025, 0.025, 0.35, 8), darkJoint, "Robot_Antenna", [0.22, 0.32, -0.1]);

  addMesh(g, new THREE.BoxGeometry(1.12, 0.96, 0.72), chassis, "Robot_Chest", [0, 1.72, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.18, 0.18, 0.1, seg), optic, "Robot_Reactor", [0, 1.75, 0.35], [Math.PI / 2, 0, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.28, 0.32, 0.34, 12), darkJoint, "Robot_Waist", [0, 1.12, 0]);
  ([-1, 1] as const).forEach((s) => {
    addMesh(g, new THREE.BoxGeometry(0.38, 0.42, 0.54), chassis, `Robot_ShoulderPod_${s}`, [s * 0.76, 1.98, 0]);
    addMesh(g, new THREE.CylinderGeometry(0.14, 0.12, 0.72, 10), darkJoint, `Robot_Arm_${s}`, [s * 0.78, 1.46, 0]);
    addMesh(g, new THREE.BoxGeometry(0.28, 0.46, 0.34), chassis, `Robot_Gauntlet_${s}`, [s * 0.78, 0.98, 0.08]);
    addMesh(g, new THREE.CylinderGeometry(0.18, 0.15, 0.55, 10), darkJoint, `Robot_Thigh_${s}`, [s * 0.3, 0.78, 0]);
    addMesh(g, new THREE.BoxGeometry(0.32, 0.56, 0.38), chassis, `Robot_LowerLeg_${s}`, [s * 0.3, 0.34, 0]);
    addMesh(g, new THREE.BoxGeometry(0.38, 0.14, 0.56), darkJoint, `Robot_Foot_${s}`, [s * 0.3, 0.07, 0.08]);
  });

  const qL = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.35, 0));
  const qR = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.35, 0));
  const q0 = new THREE.Quaternion();
  const clip = new THREE.AnimationClip("MechScan", 3.0, [
    new THREE.QuaternionKeyframeTrack("Robot_Head.quaternion", [0, 0.8, 1.5, 2.3, 3.0], [...q0.toArray(), ...qL.toArray(), ...q0.toArray(), ...qR.toArray(), ...q0.toArray()]),
  ]);
  return { group: g, animations: [clip] };
}

function buildCar(detail: "standard" | "high"): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Car_Root";
  const seg = detail === "high" ? 28 : 16;
  const paint = makeMat({ color: "#1d4ed8", roughness: 0.22, metalness: 0.82, clearcoat: 0.95, role: "primary" });
  const glass = makeMat({ color: "#0f172a", roughness: 0.08, metalness: 0.65, clearcoat: 1.0, role: "glass" });
  const carbon = makeMat({ color: "#111827", roughness: 0.38, metalness: 0.4, textureKind: "carbon", role: "secondary" });
  const rimMat = makeMat({ color: "#e2e8f0", roughness: 0.2, metalness: 0.95, role: "accent" });
  const headLight = makeMat({ color: "#f8fafc", emissive: "#e0f2fe", emissiveIntensity: 1.3, roughness: 0.1, role: "trim" });
  const tailLight = makeMat({ color: "#ef4444", emissive: "#dc2626", emissiveIntensity: 1.3, roughness: 0.15, role: "trim" });

  // Lower body chassis
  addMesh(g, new THREE.BoxGeometry(1.9, 0.44, 4.15), paint, "Car_Chassis", [0, 0.56, 0]);
  // Sculpted hood wedge & rear deck
  addMesh(g, new THREE.BoxGeometry(1.76, 0.24, 1.4), paint, "Car_Hood", [0, 0.82, 1.15], [0.1, 0, 0]);
  addMesh(g, new THREE.BoxGeometry(1.86, 0.26, 1.05), paint, "Car_RearDeck", [0, 0.86, -1.25], [-0.08, 0, 0]);
  // Glass cabin greenhouse
  addMesh(g, new THREE.BoxGeometry(1.48, 0.42, 1.75), glass, "Car_Canopy", [0, 1.02, -0.05]);
  addMesh(g, new THREE.BoxGeometry(1.52, 0.08, 1.15), paint, "Car_Roof", [0, 1.24, -0.15]);
  // Aero splitter, diffuser, side skirts & GT wing
  addMesh(g, new THREE.BoxGeometry(1.96, 0.09, 0.45), carbon, "Car_Splitter", [0, 0.34, 1.98]);
  addMesh(g, new THREE.BoxGeometry(1.88, 0.14, 0.38), carbon, "Car_Diffuser", [0, 0.36, -1.96]);
  addMesh(g, new THREE.BoxGeometry(1.96, 0.08, 0.42), carbon, "Car_SpoilerWing", [0, 1.24, -1.86], [0.12, 0, 0]);
  addMesh(g, new THREE.BoxGeometry(0.08, 0.3, 0.2), carbon, "Car_WingPylon_L", [-0.62, 1.08, -1.84]);
  addMesh(g, new THREE.BoxGeometry(0.08, 0.3, 0.2), carbon, "Car_WingPylon_R", [0.62, 1.08, -1.84]);
  // Lights
  addMesh(g, new THREE.BoxGeometry(0.42, 0.09, 0.08), headLight, "Car_Headlight_L", [-0.62, 0.68, 2.06]);
  addMesh(g, new THREE.BoxGeometry(0.42, 0.09, 0.08), headLight, "Car_Headlight_R", [0.62, 0.68, 2.06]);
  addMesh(g, new THREE.BoxGeometry(1.62, 0.08, 0.08), tailLight, "Car_TaillightBar", [0, 0.72, -2.07]);

  // Wheels
  const wheelTracks: THREE.KeyframeTrack[] = [];
  [
    [-0.96, 0.36, 1.28],
    [0.96, 0.36, 1.28],
    [-0.98, 0.38, -1.25],
    [0.98, 0.38, -1.25],
  ].forEach(([wx, wy, wz], idx) => {
    const wg = new THREE.Group();
    wg.name = `Car_Wheel_${idx}`;
    wg.position.set(wx, wy, wz);
    g.add(wg);
    addMesh(wg, new THREE.CylinderGeometry(wy, wy, 0.28, seg), carbon, `Car_Tire_${idx}`, [0, 0, 0], [0, 0, Math.PI / 2]);
    addMesh(wg, new THREE.CylinderGeometry(wy * 0.66, wy * 0.66, 0.3, 12), rimMat, `Car_Rim_${idx}`, [0, 0, 0], [0, 0, Math.PI / 2]);
    const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0));
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
    const q2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI * 2, 0, 0));
    wheelTracks.push(new THREE.QuaternionKeyframeTrack(`${wg.name}.quaternion`, [0, 0.5, 1.0], [...q0.toArray(), ...q1.toArray(), ...q2.toArray()]));
  });
  return { group: g, animations: [new THREE.AnimationClip("WheelSpin", 1.0, wheelTracks)] };
}

function buildSpaceship(detail: "standard" | "high", wingSpanMul: number): {
  group: THREE.Group;
  animations: THREE.AnimationClip[];
} {
  const g = new THREE.Group();
  g.name = "Spaceship_Root";
  const seg = detail === "high" ? 24 : 12;
  const hull = makeMat({ color: "#cbd5e1", roughness: 0.32, metalness: 0.78, textureKind: "brushed", role: "primary" });
  const accent = makeMat({ color: "#1e293b", roughness: 0.4, metalness: 0.6, textureKind: "carbon", role: "secondary" });
  const canopy = makeMat({ color: "#38bdf8", roughness: 0.08, metalness: 0.4, clearcoat: 1.0, role: "glass" });
  const thruster = makeMat({ color: "#06b6d4", emissive: "#0ea5e9", emissiveIntensity: 1.6, roughness: 0.15, role: "trim" });

  addMesh(g, new THREE.ConeGeometry(0.62, 3.8, 6), hull, "Ship_Fuselage", [0, 0.9, 0.4], [Math.PI / 2, 0, 0], [1.15, 1, 0.58]);
  addMesh(g, new THREE.SphereGeometry(0.4, seg, seg), canopy, "Ship_Cockpit", [0, 1.12, 0.55], [0, 0, 0], [0.85, 0.55, 1.65]);
  // Swept delta wings
  ([-1, 1] as const).forEach((s) => {
    const wing = new THREE.BoxGeometry(2.1 * wingSpanMul, 0.09, 1.45);
    addMesh(g, wing, hull, `Ship_Wing_${s}`, [s * 1.25 * wingSpanMul, 0.85, -0.35], [0, -s * 0.42, -s * 0.08]);
    addMesh(g, new THREE.CylinderGeometry(0.24, 0.3, 1.4, 14), accent, `Ship_Nacelle_${s}`, [s * 0.72, 0.86, -1.05], [Math.PI / 2, 0, 0]);
    addMesh(g, new THREE.CylinderGeometry(0.19, 0.19, 0.12, 16), thruster, `Ship_Thruster_${s}`, [s * 0.72, 0.86, -1.78], [Math.PI / 2, 0, 0]);
    addMesh(g, new THREE.BoxGeometry(0.08, 0.62, 0.9), accent, `Ship_Fin_${s}`, [s * 1.05, 1.22, -0.95], [0, 0, -s * 0.25]);
  });

  const clip = new THREE.AnimationClip("HoverCruise", 2.4, [
    new THREE.VectorKeyframeTrack("Spaceship_Root.position", [0, 1.2, 2.4], [0, 0, 0, 0, 0.22, 0, 0, 0, 0]),
  ]);
  return { group: g, animations: [clip] };
}

function buildChair(): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Chair_Root";
  const wood = makeMat({ color: "#7c4a2d", roughness: 0.62, metalness: 0.04, textureKind: "wood", role: "secondary" });
  const cushion = makeMat({ color: "#334155", roughness: 0.82, metalness: 0.02, textureKind: "stone", role: "primary" });
  const brass = makeMat({ color: "#d4af37", roughness: 0.28, metalness: 0.92, role: "trim" });

  addMesh(g, new THREE.BoxGeometry(1.55, 0.26, 1.45), cushion, "Chair_Seat", [0, 0.82, 0.05]);
  addMesh(g, new THREE.BoxGeometry(1.55, 1.15, 0.24), cushion, "Chair_Back", [0, 1.46, -0.62], [-0.22, 0, 0]);
  addMesh(g, new THREE.BoxGeometry(1.68, 0.12, 1.56), wood, "Chair_FrameDeck", [0, 0.66, 0]);
  ([-1, 1] as const).forEach((s) => {
    addMesh(g, new THREE.BoxGeometry(0.14, 0.1, 1.32), wood, `Chair_Arm_${s}`, [s * 0.84, 1.2, 0.02]);
    addMesh(g, new THREE.CylinderGeometry(0.06, 0.045, 0.64, 10), wood, `Chair_FrontLeg_${s}`, [s * 0.68, 0.34, 0.56], [-0.1, 0, -s * 0.08]);
    addMesh(g, new THREE.CylinderGeometry(0.06, 0.045, 0.68, 10), wood, `Chair_BackLeg_${s}`, [s * 0.68, 0.34, -0.58], [0.16, 0, -s * 0.08]);
    addMesh(g, new THREE.CylinderGeometry(0.048, 0.048, 0.12, 10), brass, `Chair_FerruleF_${s}`, [s * 0.71, 0.06, 0.59]);
    addMesh(g, new THREE.CylinderGeometry(0.048, 0.048, 0.12, 10), brass, `Chair_FerruleB_${s}`, [s * 0.71, 0.06, -0.64]);
  });
  return { group: g, animations: [] };
}

function buildTable(): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Table_Root";
  const top = makeMat({ color: "#6b4226", roughness: 0.45, metalness: 0.06, clearcoat: 0.35, textureKind: "wood", role: "primary" });
  const leg = makeMat({ color: "#1e293b", roughness: 0.36, metalness: 0.78, textureKind: "brushed", role: "secondary" });
  const brass = makeMat({ color: "#d4af37", roughness: 0.25, metalness: 0.94, role: "trim" });

  addMesh(g, new THREE.BoxGeometry(3.2, 0.14, 1.65), top, "Table_Top", [0, 1.48, 0]);
  addMesh(g, new THREE.BoxGeometry(2.6, 0.08, 1.25), leg, "Table_Apron", [0, 1.38, 0]);
  ([-1, 1] as const).forEach((s) => {
    addMesh(g, new THREE.CylinderGeometry(0.24, 0.36, 1.36, 18), leg, `Table_Pedestal_${s}`, [s * 0.98, 0.68, 0]);
    addMesh(g, new THREE.CylinderGeometry(0.42, 0.44, 0.08, 18), brass, `Table_BaseRing_${s}`, [s * 0.98, 0.04, 0]);
  });
  addMesh(g, new THREE.BoxGeometry(1.96, 0.06, 0.08), brass, "Table_Stretcher", [0, 0.45, 0]);
  return { group: g, animations: [] };
}

function buildBuilding(): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Building_Root";
  const glass = makeMat({ color: "#1e3a5f", roughness: 0.12, metalness: 0.85, clearcoat: 1.0, role: "primary" });
  const frame = makeMat({ color: "#94a3b8", roughness: 0.32, metalness: 0.82, textureKind: "brushed", role: "secondary" });
  const glow = makeMat({ color: "#38bdf8", emissive: "#0ea5e9", emissiveIntensity: 0.9, roughness: 0.15, role: "trim" });

  addMesh(g, new THREE.BoxGeometry(2.8, 0.24, 2.8), frame, "Building_Plaza", [0, 0.12, 0]);
  addMesh(g, new THREE.BoxGeometry(1.9, 1.4, 1.9), glass, "Building_Tier1", [0, 0.94, 0]);
  addMesh(g, new THREE.BoxGeometry(1.45, 1.35, 1.45), glass, "Building_Tier2", [0, 2.3, 0]);
  addMesh(g, new THREE.BoxGeometry(1.0, 1.15, 1.0), glass, "Building_Tier3", [0, 3.55, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.04, 0.12, 1.1, 10), frame, "Building_Spire", [0, 4.68, 0]);
  // Structural corner fins
  [-1, 1].forEach((sx) =>
    [-1, 1].forEach((sz) => {
      addMesh(g, new THREE.BoxGeometry(0.14, 3.9, 0.14), frame, `Building_Fin_${sx}_${sz}`, [sx * 0.98, 2.15, sz * 0.98]);
    })
  );
  // Luminous floor bands
  [1.64, 2.98, 4.12].forEach((y, i) => {
    const w = 1.94 - i * 0.45;
    addMesh(g, new THREE.BoxGeometry(w, 0.06, w), glow, `Building_Band_${i}`, [0, y, 0]);
  });
  return { group: g, animations: [] };
}

function buildSword(): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Sword_Root";
  const blade = makeMat({ color: "#e2e8f0", roughness: 0.12, metalness: 0.96, textureKind: "brushed", role: "primary" });
  const guard = makeMat({ color: "#d4af37", roughness: 0.25, metalness: 0.94, role: "trim" });
  const grip = makeMat({ color: "#2d1f18", roughness: 0.78, metalness: 0.05, textureKind: "wood", role: "secondary" });
  const gem = makeMat({ color: "#38bdf8", emissive: "#0ea5e9", emissiveIntensity: 0.9, roughness: 0.08, role: "glass" });

  addMesh(g, new THREE.BoxGeometry(0.24, 2.85, 0.06), blade, "Sword_Blade", [0, 2.62, 0], [0, 0, 0], [1, 1, 1]);
  addMesh(g, new THREE.ConeGeometry(0.17, 0.65, 4), blade, "Sword_Tip", [0, 4.35, 0], [0, Math.PI / 4, 0], [1, 1, 0.28]);
  addMesh(g, new THREE.BoxGeometry(1.12, 0.16, 0.2), guard, "Sword_Crossguard", [0, 1.15, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.085, 0.075, 0.92, 12), grip, "Sword_Grip", [0, 0.64, 0]);
  addMesh(g, new THREE.OctahedronGeometry(0.14), gem, "Sword_PommelGem", [0, 0.14, 0]);
  return { group: g, animations: [] };
}

function buildTree(): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Tree_Root";
  const bark = makeMat({ color: "#5b3a24", roughness: 0.85, metalness: 0.0, textureKind: "wood", role: "secondary" });
  const leafA = makeMat({ color: "#15803d", roughness: 0.74, metalness: 0.02, textureKind: "stone", role: "primary" });
  const leafB = makeMat({ color: "#22c55e", roughness: 0.7, metalness: 0.02, textureKind: "stone", role: "accent" });

  addMesh(g, new THREE.CylinderGeometry(0.18, 0.36, 1.9, 10), bark, "Tree_Trunk", [0, 0.95, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.16, 0.8, 8), bark, "Tree_Branch_L", [-0.36, 1.72, 0], [0, 0, 0.72]);
  addMesh(g, new THREE.CylinderGeometry(0.08, 0.15, 0.75, 8), bark, "Tree_Branch_R", [0.34, 1.85, 0.12], [0.15, 0, -0.68]);
  addMesh(g, new THREE.IcosahedronGeometry(0.95, 1), leafA, "Tree_Canopy_Main", [0, 2.75, 0]);
  addMesh(g, new THREE.IcosahedronGeometry(0.68, 1), leafB, "Tree_Canopy_L", [-0.72, 2.28, 0.15]);
  addMesh(g, new THREE.IcosahedronGeometry(0.62, 1), leafB, "Tree_Canopy_R", [0.68, 2.38, -0.18]);
  addMesh(g, new THREE.IcosahedronGeometry(0.55, 1), leafA, "Tree_Canopy_Top", [0.12, 3.35, 0.1]);
  return { group: g, animations: [] };
}

function buildLamp(): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Lamp_Root";
  const marble = makeMat({ color: "#1f2937", roughness: 0.25, metalness: 0.15, textureKind: "stone", role: "secondary" });
  const brass = makeMat({ color: "#d4af37", roughness: 0.24, metalness: 0.94, role: "primary" });
  const shade = makeMat({ color: "#0f172a", roughness: 0.32, metalness: 0.65, doubleSide: true, role: "accent" });
  const bulb = makeMat({ color: "#fef9c3", emissive: "#f59e0b", emissiveIntensity: 1.7, roughness: 0.1, role: "trim" });

  addMesh(g, new THREE.CylinderGeometry(0.62, 0.68, 0.18, 24), marble, "Lamp_Base", [0, 0.09, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.055, 0.055, 1.55, 12), brass, "Lamp_LowerArm", [0, 0.92, -0.18], [-0.22, 0, 0]);
  addMesh(g, new THREE.CylinderGeometry(0.045, 0.045, 1.1, 12), brass, "Lamp_UpperArm", [0, 1.92, 0.08], [0.58, 0, 0]);
  addMesh(g, new THREE.ConeGeometry(0.58, 0.56, 24, 1, true), shade, "Lamp_Shade", [0, 2.02, 0.55], [0.22, 0, 0]);
  addMesh(g, new THREE.SphereGeometry(0.18, 16, 16), bulb, "Lamp_Bulb", [0, 1.88, 0.52]);
  return { group: g, animations: [] };
}

function buildCrystal(): { group: THREE.Group; animations: THREE.AnimationClip[] } {
  const g = new THREE.Group();
  g.name = "Crystal_Root";
  const rock = makeMat({ color: "#1e293b", roughness: 0.85, metalness: 0.1, textureKind: "stone", role: "secondary" });
  const gem = makeMat({
    color: "#38bdf8",
    roughness: 0.08,
    metalness: 0.15,
    transmission: 0.68,
    emissive: "#0284c7",
    emissiveIntensity: 0.45,
    clearcoat: 1.0,
    role: "primary",
  });

  addMesh(g, new THREE.DodecahedronGeometry(0.88, 0), rock, "Crystal_BaseRock", [0, 0.42, 0], [0, 0, 0], [1.25, 0.55, 1.25]);
  const spires: Array<[number, number, number, number, number, number, number]> = [
    [0, 1.65, 0, 0.42, 2.45, 0.06, -0.04],
    [-0.52, 1.22, 0.2, 0.28, 1.65, 0.15, 0.36],
    [0.48, 1.15, -0.18, 0.26, 1.5, -0.2, -0.34],
    [0.18, 1.02, 0.44, 0.22, 1.25, 0.35, -0.12],
    [-0.22, 0.96, -0.42, 0.22, 1.2, -0.36, 0.14],
  ];
  spires.forEach(([x, y, z, r, h, rx, rz], i) => {
    addMesh(g, new THREE.CylinderGeometry(0.06, r, h, 6), gem, `Crystal_Spire_${i}`, [x, y, z], [rx, i * 0.6, rz]);
  });
  const clip = new THREE.AnimationClip("CrystalPulseSpin", 4.0, [
    new THREE.QuaternionKeyframeTrack(
      "Crystal_Root.quaternion",
      [0, 2.0, 4.0],
      [
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 2, 0)).toArray(),
      ]
    ),
  ]);
  return { group: g, animations: [clip] };
}

async function loadSafeImage(url?: string): Promise<HTMLImageElement | null> {
  if (!url || !canUseCanvas()) return null;
  return new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = url;
  });
}

/**
 * Multi-part 3D Celestial Angel Hologram sculpture crafted with layered articulated wings,
 * dual-ring diamond halo, sculpted bodice/torso/limbs, tiered flowing gown petals,
 * dual-tone hair ribbons, sapphire crystal pendants, and optional projected artwork/normal cues.
 */
async function buildAngelHologram(
  detailLevel: "standard" | "high",
  sourceDataUrl?: string,
  normalMapDataUrl?: string
): Promise<{
  group: THREE.Group;
  animations: THREE.AnimationClip[];
}> {
  const g = new THREE.Group();
  g.name = "AngelHologram_Root";

  const featherWhiteMat = makeMat({
    color: "#e2e8f0",
    roughness: 0.34,
    metalness: 0.14,
    clearcoat: 0.45,
    emissive: "#60a5fa",
    emissiveIntensity: 0.16,
    textureKind: "feather",
    role: "primary",
  });
  const featherTipMat = makeMat({
    color: "#bae6fd",
    roughness: 0.28,
    metalness: 0.2,
    emissive: "#38bdf8",
    emissiveIntensity: 0.24,
    role: "primary",
  });
  const obsidianMat = makeMat({
    color: "#0f172a",
    roughness: 0.3,
    metalness: 0.58,
    clearcoat: 0.65,
    emissive: "#0c4a6e",
    emissiveIntensity: 0.18,
    role: "secondary",
  });
  const laceSilverMat = makeMat({
    color: "#cbd5e1",
    roughness: 0.36,
    metalness: 0.42,
    emissive: "#93c5fd",
    emissiveIntensity: 0.18,
    role: "secondary",
  });
  const skinMat = makeMat({
    color: "#e9e6f5",
    roughness: 0.46,
    metalness: 0.05,
    clearcoat: 0.2,
    emissive: "#7dd3fc",
    emissiveIntensity: 0.1,
    role: "primary",
  });
  const sapphireMat = makeMat({
    color: "#38bdf8",
    roughness: 0.08,
    metalness: 0.22,
    transmission: 0.58,
    emissive: "#2563eb",
    emissiveIntensity: 0.95,
    clearcoat: 1.0,
    role: "trim",
  });
  const haloMetalMat = makeMat({
    color: "#e0f2fe",
    roughness: 0.14,
    metalness: 0.88,
    emissive: "#38bdf8",
    emissiveIntensity: 0.55,
    role: "trim",
  });

  // Base glowing crystal projector ring beneath winged boots
  const baseRing = addMesh(
    g,
    new THREE.TorusGeometry(0.92, 0.022, 12, 64),
    haloMetalMat,
    "Angel_BaseHalo",
    [0, 0.06, 0],
    [Math.PI / 2, 0, 0]
  );
  baseRing.castShadow = false;
  addMesh(
    g,
    new THREE.TorusGeometry(0.62, 0.012, 10, 48),
    sapphireMat,
    "Angel_BaseInnerRing",
    [0, 0.09, 0],
    [Math.PI / 2, 0, 0]
  );

  const body = new THREE.Group();
  body.name = "Angel_Body";
  body.position.y = 0.06;
  g.add(body);

  // Legs & sculpted winged boots
  const legGeo = new THREE.CylinderGeometry(0.088, 0.064, 0.92, detailLevel === "high" ? 16 : 12);
  addMesh(body, legGeo, skinMat, "Angel_Leg_L", [-0.11, 1.06, 0.02], [0.06, 0, -0.05]);
  addMesh(body, legGeo, skinMat, "Angel_Leg_R", [0.12, 1.02, -0.04], [-0.08, 0, 0.06]);

  const bootGeo = new THREE.CylinderGeometry(0.072, 0.048, 0.62, 12);
  addMesh(body, bootGeo, obsidianMat, "Angel_Boot_L", [-0.14, 0.44, 0.06], [0.14, 0, -0.04]);
  addMesh(body, bootGeo, obsidianMat, "Angel_Boot_R", [0.14, 0.4, -0.06], [-0.12, 0, 0.05]);

  // Mini ankle wing fins on boots
  [-1, 1].forEach((side) => {
    const fin = new THREE.ConeGeometry(0.055, 0.24, 4);
    addMesh(
      body,
      fin,
      featherTipMat,
      `Angel_BootWing_${side < 0 ? "L" : "R"}`,
      [side * 0.21, 0.46, -0.02],
      [0.35, side * 0.4, side * -0.9],
      [0.45, 1, 1]
    );
    addMesh(
      body,
      new THREE.OctahedronGeometry(0.045, 0),
      sapphireMat,
      `Angel_BootGem_${side < 0 ? "L" : "R"}`,
      [side * 0.14, 0.64, 0.07]
    );
  });

  // Layered flowing obsidian + silver-lace gown skirt (tiered 3D fluted ribbons)
  const skirtGroup = new THREE.Group();
  skirtGroup.name = "Angel_FlowingGown";
  skirtGroup.position.set(0, 1.48, -0.02);
  body.add(skirtGroup);

  const petalCount = detailLevel === "high" ? 14 : 10;
  for (let i = 0; i < petalCount; i++) {
    const angle = (i / petalCount) * Math.PI * 2;
    // Open front slightly so legs stay gracefully visible
    const isFrontGap = Math.cos(angle) > 0.68;
    const h = isFrontGap ? 0.56 : 1.08 + Math.sin(i * 1.7) * 0.24;
    const flare = isFrontGap ? 0.36 : 0.68 + Math.cos(i * 1.3) * 0.14;
    const petal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, flare * 0.42, h, 6, 1, true),
      i % 3 === 0 ? laceSilverMat : obsidianMat
    );
    petal.name = `Angel_GownPetal_${i}`;
    petal.position.set(
      Math.sin(angle) * (isFrontGap ? 0.2 : 0.32),
      -h * 0.46,
      Math.cos(angle) * (isFrontGap ? 0.14 : 0.28)
    );
    petal.rotation.set(
      Math.cos(angle) * (isFrontGap ? -0.35 : 0.42),
      angle,
      -Math.sin(angle) * 0.42
    );
    petal.castShadow = true;
    petal.receiveShadow = true;
    skirtGroup.add(petal);

    // Hanging sapphire crystal drops around gown rim
    if (i % 2 === 0 && !isFrontGap) {
      addMesh(
        skirtGroup,
        new THREE.OctahedronGeometry(0.052, 0),
        sapphireMat,
        `Angel_GownGem_${i}`,
        [Math.sin(angle) * 0.58, -0.78 - (i % 4) * 0.08, Math.cos(angle) * 0.48],
        [0, angle, 0],
        [0.7, 1.85, 0.7]
      );
    }
  }

  // Sculpted torso, corset & bodice using LatheGeometry for authentic silhouette
  const torsoPts = [
    new THREE.Vector2(0.02, 0.0),
    new THREE.Vector2(0.24, 0.08),
    new THREE.Vector2(0.16, 0.28),
    new THREE.Vector2(0.15, 0.42),
    new THREE.Vector2(0.23, 0.62),
    new THREE.Vector2(0.2, 0.76),
    new THREE.Vector2(0.08, 0.86),
    new THREE.Vector2(0.06, 0.96),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, detailLevel === "high" ? 28 : 18);
  addMesh(body, torsoGeo, obsidianMat, "Angel_CorsetTorso", [0, 1.44, 0], [0, 0, 0], [1.0, 1.0, 0.76]);

  // Center sapphire chest brooch & waist diamond
  addMesh(body, new THREE.OctahedronGeometry(0.075, 0), sapphireMat, "Angel_ChestGem", [0, 2.0, 0.16], [0, 0, 0], [0.75, 1.45, 0.55]);
  addMesh(body, new THREE.OctahedronGeometry(0.095, 0), sapphireMat, "Angel_WaistGem", [0, 1.62, 0.16], [0, 0, 0], [0.8, 1.55, 0.6]);

  // Shoulders & graceful extended arms
  [-1, 1].forEach((side) => {
    const label = side < 0 ? "L" : "R";
    addMesh(body, new THREE.SphereGeometry(0.09, 12, 12), skinMat, `Angel_Shoulder_${label}`, [side * 0.25, 2.16, 0]);
    addMesh(
      body,
      new THREE.CylinderGeometry(0.055, 0.044, 0.58, 10),
      skinMat,
      `Angel_UpperArm_${label}`,
      [side * 0.4, 1.9, 0.05],
      [0.18, 0, side * -0.58]
    );
    // Flowing translucent gothic sleeve drape
    addMesh(
      body,
      new THREE.ConeGeometry(0.18, 0.52, 8, 1, true),
      obsidianMat,
      `Angel_Sleeve_${label}`,
      [side * 0.44, 1.82, -0.02],
      [0.1, 0, side * -0.52]
    );
    addMesh(
      body,
      new THREE.CylinderGeometry(0.04, 0.032, 0.42, 10),
      skinMat,
      `Angel_Forearm_${label}`,
      [side * 0.6, 1.62, 0.14],
      [0.32, 0, side * -0.78]
    );
  });

  // Head & sculpted gothic crown
  const headGroup = new THREE.Group();
  headGroup.name = "Angel_Head";
  headGroup.position.set(0, 2.48, 0.02);
  body.add(headGroup);

  addMesh(headGroup, new THREE.SphereGeometry(0.175, 20, 20), skinMat, "Angel_HeadSphere", [0, 0, 0], [0, 0, 0], [0.92, 1.06, 0.94]);
  // Luminous sapphire eyes
  [-1, 1].forEach((side) => {
    addMesh(
      headGroup,
      new THREE.SphereGeometry(0.026, 10, 10),
      sapphireMat,
      `Angel_Eye_${side < 0 ? "L" : "R"}`,
      [side * 0.062, -0.012, 0.148],
      [0, 0, 0],
      [1.1, 0.85, 0.5]
    );
  });

  // Dual black-and-white hair crown & flowing hair ribbons
  const hairCount = detailLevel === "high" ? 12 : 8;
  for (let i = 0; i < hairCount; i++) {
    const spread = ((i / (hairCount - 1)) - 0.5) * 1.1;
    const isDarkStrand = i >= Math.floor(hairCount / 2) && i % 2 === 1;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(spread * 0.22, 0.12, -0.04),
      new THREE.Vector3(spread * 0.62, -0.25, -0.18),
      new THREE.Vector3(spread * 0.96, -0.72, -0.22 + Math.abs(spread) * 0.18),
      new THREE.Vector3(spread * 1.18, -1.25 - (i % 3) * 0.12, -0.14),
    ]);
    const tube = new THREE.TubeGeometry(curve, 14, 0.036 + (i % 2) * 0.012, 6, false);
    addMesh(
      headGroup,
      tube,
      isDarkStrand ? obsidianMat : laceSilverMat,
      `Angel_HairRibbon_${i}`
    );
  }
  // Obsidian crown tiara spikes
  for (let c = -2; c <= 2; c++) {
    addMesh(
      headGroup,
      new THREE.ConeGeometry(0.028, 0.16 - Math.abs(c) * 0.022, 4),
      c === 0 ? sapphireMat : obsidianMat,
      `Angel_CrownSpike_${c + 2}`,
      [c * 0.075, 0.2, 0.06],
      [-0.25, 0, c * -0.18]
    );
  }

  // Multi-ring Celestial Diamond Halo floating above head
  const haloGroup = new THREE.Group();
  haloGroup.name = "Angel_CelestialHalo";
  haloGroup.position.set(0, 0.44, -0.02);
  haloGroup.rotation.x = 0.24;
  headGroup.add(haloGroup);

  addMesh(haloGroup, new THREE.TorusGeometry(0.46, 0.018, 12, 64), haloMetalMat, "Angel_HaloOuter", [0, 0, 0], [Math.PI / 2, 0, 0]);
  addMesh(haloGroup, new THREE.TorusGeometry(0.36, 0.01, 10, 48), haloMetalMat, "Angel_HaloInner", [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let h = 0; h < 6; h++) {
    const a = (h / 6) * Math.PI * 2;
    const isMain = h === 0;
    addMesh(
      haloGroup,
      new THREE.OctahedronGeometry(isMain ? 0.095 : 0.048, 0),
      sapphireMat,
      `Angel_HaloStar_${h}`,
      [Math.sin(a) * 0.46, 0, Math.cos(a) * 0.46],
      [0, a, 0],
      [0.72, 1.55, 0.42]
    );
  }

  // Articulated Feathered Angel Wings (left & right swept arcs)
  const buildWingSide = (side: -1 | 1): THREE.Group => {
    const wing = new THREE.Group();
    wing.name = side < 0 ? "Angel_Wing_L" : "Angel_Wing_R";
    wing.position.set(side * 0.14, 2.08, -0.16);
    body.add(wing);

    const primaryCount = detailLevel === "high" ? 13 : 9;
    const secondaryCount = detailLevel === "high" ? 9 : 6;

    // Wing bone spine curve
    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.42, 0.46, -0.18),
      new THREE.Vector3(side * 0.88, 0.92, -0.32),
      new THREE.Vector3(side * 1.24, 1.18, -0.38),
    ]);
    addMesh(wing, new THREE.TubeGeometry(spineCurve, 12, 0.045, 8, false), obsidianMat, `Angel_WingSpine_${side < 0 ? "L" : "R"}`);

    for (let i = 0; i < primaryCount; i++) {
      const t = i / (primaryCount - 1);
      const pt = spineCurve.getPoint(Math.min(1, 0.22 + t * 0.78));
      const len = 0.75 + (1 - Math.abs(t - 0.55) * 1.1) * 0.72;
      const geo = new THREE.ConeGeometry(0.11 - t * 0.032, len, 5);
      const feather = addMesh(
        wing,
        geo,
        i > primaryCount - 4 ? featherTipMat : featherWhiteMat,
        `Angel_PrimaryFeather_${side < 0 ? "L" : "R"}_${i}`,
        [pt.x + side * (0.28 + t * 0.16), pt.y - len * 0.16 + (t > 0.7 ? 0.24 : 0), pt.z - t * 0.06],
        [0.08 + t * 0.06, side * -0.18, side * (-0.52 - t * 0.78)],
        [0.34, 1.0, 1.15]
      );
      feather.castShadow = true;
    }

    for (let i = 0; i < secondaryCount; i++) {
      const t = i / (secondaryCount - 1);
      const pt = spineCurve.getPoint(0.15 + t * 0.6);
      const len = 0.55 + (1 - t) * 0.42;
      addMesh(
        wing,
        new THREE.ConeGeometry(0.085, len, 5),
        featherTipMat,
        `Angel_SecondaryFeather_${side < 0 ? "L" : "R"}_${i}`,
        [pt.x + side * 0.14, pt.y - 0.45 - t * 0.18, pt.z + 0.06],
        [0.18, side * -0.12, side * (-0.28 - t * 0.45)],
        [0.3, 1.0, 1.0]
      );
    }

    // Dangling sapphire wing-chain crystal gems
    for (let d = 0; d < 3; d++) {
      const pt = spineCurve.getPoint(0.45 + d * 0.22);
      addMesh(
        wing,
        new THREE.OctahedronGeometry(0.052, 0),
        sapphireMat,
        `Angel_WingGem_${side < 0 ? "L" : "R"}_${d}`,
        [pt.x + side * 0.18, pt.y - 0.36 - d * 0.12, pt.z + 0.08],
        [0, 0, 0],
        [0.65, 1.75, 0.65]
      );
    }

    return wing;
  };

  const leftWing = buildWingSide(-1);
  const rightWing = buildWingSide(1);

  // Optional holographic artwork relief core medallion projected from the user's attached angel artwork
  if (sourceDataUrl && canUseCanvas()) {
    const img = await loadSafeImage(sourceDataUrl);
    if (img) {
      const normImg = normalMapDataUrl ? await loadSafeImage(normalMapDataUrl) : null;
      const aspect = (img.naturalWidth || 1) / Math.max(1, img.naturalHeight || 1);
      const artH = 2.65;
      const artW = artH * aspect;
      const artGeo = new THREE.PlaneGeometry(artW, artH, 32, 32);

      // Subtle curved holographic projection displacement derived from luminance
      const c = document.createElement("canvas");
      const sz = 64;
      c.width = sz;
      c.height = sz;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, sz, sz);
        const px = ctx.getImageData(0, 0, sz, sz).data;
        const pos = artGeo.attributes.position;
        const uv = artGeo.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const u = Math.min(0.999, Math.max(0, uv.getX(i)));
          const v = Math.min(0.999, Math.max(0, 1 - uv.getY(i)));
          const idx = (Math.floor(v * (sz - 1)) * sz + Math.floor(u * (sz - 1))) * 4;
          const lum = (0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2]) / 255;
          pos.setZ(i, lum * 0.28 - 0.06);
        }
        artGeo.computeVertexNormals();
      }

      const colorTex = new THREE.Texture(img);
      colorTex.colorSpace = THREE.SRGBColorSpace;
      colorTex.needsUpdate = true;

      let normalTex: THREE.Texture | undefined;
      if (normImg) {
        normalTex = new THREE.Texture(normImg);
        normalTex.needsUpdate = true;
      }

      const artMat = new THREE.MeshPhysicalMaterial({
        map: colorTex,
        normalMap: normalTex,
        normalScale: new THREE.Vector2(0.85, 0.85),
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        roughness: 0.25,
        metalness: 0.1,
        emissive: new THREE.Color("#38bdf8"),
        emissiveIntensity: 0.22,
        side: THREE.DoubleSide,
      });
      artMat.userData.role = "accent";

      const artLayer = new THREE.Mesh(artGeo, artMat);
      artLayer.name = "Angel_ArtworkHoloProjection";
      artLayer.position.set(0, 1.56, 0.05);
      body.add(artLayer);
    }
  }

  // Smooth idle float + breathing wing animation clip
  const clip = new THREE.AnimationClip("AngelHologramFloat", 4.0, [
    new THREE.VectorKeyframeTrack(
      "Angel_Body.position",
      [0, 1.0, 2.0, 3.0, 4.0],
      [0, 0.06, 0, 0, 0.14, 0, 0, 0.06, 0, 0, 0.14, 0, 0, 0.06, 0]
    ),
    new THREE.QuaternionKeyframeTrack(
      `${leftWing.name}.quaternion`,
      [0, 2.0, 4.0],
      [
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.12, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.28, 0.04)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.12, 0)).toArray(),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      `${rightWing.name}.quaternion`,
      [0, 2.0, 4.0],
      [
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.12, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.28, -0.04)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.12, 0)).toArray(),
      ]
    ),
    new THREE.QuaternionKeyframeTrack(
      "Angel_CelestialHalo.quaternion",
      [0, 2.0, 4.0],
      [
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, 0, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, Math.PI, 0)).toArray(),
        ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, Math.PI * 2, 0)).toArray(),
      ]
    ),
  ]);

  return { group: g, animations: [clip] };
}

/**
 * Dual-Shell Volumetric 3D Image-to-3D Reconstruction (NO flat box backing frame).
 * Automatically masks dark/light/transparent backgrounds from the image corners,
 * builds a displaced front surface + mirrored sculpted back shell + edge rim skirt,
 * computes smooth vertex normals, and optionally applies a supplied normal map.
 */
async function buildImageRelief(
  sourceDataUrl?: string,
  normalMapDataUrl?: string
): Promise<{
  group: THREE.Group;
  animations: THREE.AnimationClip[];
}> {
  const g = new THREE.Group();
  g.name = "ImageRelief_Root";

  const segs = 56;
  const frontGeo = new THREE.PlaneGeometry(2.8, 2.8, segs, segs);
  const backGeo = new THREE.PlaneGeometry(2.8, 2.8, segs, segs);
  let albedoTex: THREE.Texture | undefined;
  let alphaTex: THREE.Texture | undefined;
  let normalTex: THREE.Texture | undefined;
  let hasAlphaMask = false;

  if (sourceDataUrl && canUseCanvas()) {
    const img = await loadSafeImage(sourceDataUrl);
    if (img) {
      const normImg = normalMapDataUrl ? await loadSafeImage(normalMapDataUrl) : null;
      const aspect = (img.naturalWidth || 1) / Math.max(1, img.naturalHeight || 1);
      if (aspect > 1.05) {
        frontGeo.scale(1, 1 / aspect, 1);
        backGeo.scale(1, 1 / aspect, 1);
      } else if (aspect < 0.95) {
        frontGeo.scale(aspect, 1, 1);
        backGeo.scale(aspect, 1, 1);
      }

      const c = document.createElement("canvas");
      const size = 96;
      c.width = size;
      c.height = size;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, size, size);
        const px = ctx.getImageData(0, 0, size, size).data;

        // Detect background polarity from corners
        let cornerLum = 0;
        let cornerAlpha = 0;
        let cCount = 0;
        for (const cx of [0, 1, size - 2, size - 1]) {
          for (const cy of [0, 1, size - 2, size - 1]) {
            const ci = (cy * size + cx) * 4;
            cornerLum += (0.299 * px[ci] + 0.587 * px[ci + 1] + 0.114 * px[ci + 2]) / 255;
            cornerAlpha += px[ci + 3] / 255;
            cCount += 1;
          }
        }
        const bgIsDark = cornerAlpha / cCount > 0.35 && cornerLum / cCount < 0.16;
        const bgIsLight = cornerAlpha / cCount > 0.35 && cornerLum / cCount > 0.84;

        // Generate soft foreground alpha mask so background drops cleanly away
        const maskCanvas = document.createElement("canvas");
        maskCanvas.width = size;
        maskCanvas.height = size;
        const mCtx = maskCanvas.getContext("2d");
        const mImg = mCtx?.createImageData(size, size);

        const posF = frontGeo.attributes.position;
        const posB = backGeo.attributes.position;
        const uvF = frontGeo.attributes.uv;

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const lum = (0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2]) / 255;
            const a = px[idx + 3] / 255;
            let fgWeight = a;
            if (bgIsDark) fgWeight = Math.min(1, Math.max(0, (lum - 0.04) / 0.22)) * a;
            else if (bgIsLight) fgWeight = Math.min(1, Math.max(0, (0.94 - lum) / 0.22)) * a;
            if (mImg) {
              const v = Math.round(fgWeight * 255);
              mImg.data[idx] = v;
              mImg.data[idx + 1] = v;
              mImg.data[idx + 2] = v;
              mImg.data[idx + 3] = 255;
            }
          }
        }
        if (mCtx && mImg) {
          mCtx.putImageData(mImg, 0, 0);
          alphaTex = new THREE.CanvasTexture(maskCanvas);
          alphaTex.needsUpdate = true;
          hasAlphaMask = bgIsDark || bgIsLight || cornerAlpha / cCount < 0.35;
        }

        // Displace front shell forward and sculpted mirrored back shell backward (volumetric depth)
        for (let i = 0; i < posF.count; i++) {
          const u = Math.min(0.999, Math.max(0, uvF.getX(i)));
          const v = Math.min(0.999, Math.max(0, 1 - uvF.getY(i)));
          const sx = Math.floor(u * (size - 1));
          const sy = Math.floor(v * (size - 1));
          const idx = (sy * size + sx) * 4;
          const lum = (0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2]) / 255;
          const alpha = px[idx + 3] / 255;

          // Center-weighted volume bulge so the silhouette has rounded 3D thickness
          const cx = (u - 0.5) * 2;
          const cy = (v - 0.5) * 2;
          const radial = Math.max(0, 1 - Math.sqrt(cx * cx + cy * cy) * 0.85);
          const fgBoost = bgIsDark
            ? Math.min(1, Math.max(0, (lum - 0.04) / 0.25))
            : bgIsLight
            ? Math.min(1, Math.max(0, (0.94 - lum) / 0.25))
            : alpha;

          const depthFront = fgBoost * (0.14 + lum * 0.44 + radial * 0.22);
          const depthBack = -fgBoost * (0.1 + lum * 0.24 + radial * 0.18);

          posF.setZ(i, depthFront);
          posB.setZ(i, depthBack);
        }
        frontGeo.computeVertexNormals();
        backGeo.computeVertexNormals();
      }

      albedoTex = new THREE.Texture(img);
      albedoTex.colorSpace = THREE.SRGBColorSpace;
      albedoTex.needsUpdate = true;

      if (normImg) {
        normalTex = new THREE.Texture(normImg);
        normalTex.needsUpdate = true;
      }
    }
  } else {
    // Clean sculpted fallback diamond relief when running headless or without an uploaded image
    const posF = frontGeo.attributes.position;
    const posB = backGeo.attributes.position;
    for (let i = 0; i < posF.count; i++) {
      const x = posF.getX(i) / 1.4;
      const y = posF.getY(i) / 1.4;
      const dome = Math.max(0, 1 - (x * x + y * y));
      posF.setZ(i, dome * 0.55);
      posB.setZ(i, -dome * 0.35);
    }
    frontGeo.computeVertexNormals();
    backGeo.computeVertexNormals();
  }

  const frontMat = new THREE.MeshPhysicalMaterial({
    color: albedoTex ? 0xffffff : 0x7dd3fc,
    map: albedoTex,
    alphaMap: hasAlphaMask ? alphaTex : undefined,
    alphaTest: hasAlphaMask ? 0.18 : 0,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.9, 0.9),
    transparent: hasAlphaMask,
    roughness: 0.36,
    metalness: 0.16,
    clearcoat: 0.38,
    side: THREE.FrontSide,
  });
  frontMat.userData.role = "primary";

  const backMat = new THREE.MeshPhysicalMaterial({
    color: albedoTex ? 0xdbeafe : 0x38bdf8,
    map: albedoTex,
    alphaMap: hasAlphaMask ? alphaTex : undefined,
    alphaTest: hasAlphaMask ? 0.18 : 0,
    transparent: hasAlphaMask,
    opacity: 0.92,
    roughness: 0.48,
    metalness: 0.24,
    emissive: new THREE.Color("#0c4a6e"),
    emissiveIntensity: 0.28,
    side: THREE.BackSide,
  });
  backMat.userData.role = "secondary";

  // Luminous sapphire rim ring beneath the floating volumetric sculpture
  const rimMat = makeMat({
    color: "#7dd3fc",
    emissive: "#0ea5e9",
    emissiveIntensity: 0.85,
    roughness: 0.18,
    metalness: 0.78,
    role: "trim",
  });

  addMesh(g, frontGeo, frontMat, "ImageRelief_FrontShell", [0, 1.65, 0.02]);
  addMesh(g, backGeo, backMat, "ImageRelief_BackShell", [0, 1.65, -0.02]);
  addMesh(g, new THREE.TorusGeometry(0.95, 0.02, 12, 64), rimMat, "ImageRelief_HoloBaseRing", [0, 0.08, 0], [Math.PI / 2, 0, 0]);

  const clip = new THREE.AnimationClip("VolumetricReliefHover", 4.0, [
    new THREE.VectorKeyframeTrack(
      "ImageRelief_FrontShell.position",
      [0, 2.0, 4.0],
      [0, 1.65, 0.02, 0, 1.74, 0.02, 0, 1.65, 0.02]
    ),
    new THREE.VectorKeyframeTrack(
      "ImageRelief_BackShell.position",
      [0, 2.0, 4.0],
      [0, 1.65, -0.02, 0, 1.74, -0.02, 0, 1.65, -0.02]
    ),
  ]);

  return { group: g, animations: [clip] };
}

function groundGroupBottomCenter(group: THREE.Group): void {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (!box.isEmpty()) {
    const center = new THREE.Vector3();
    box.getCenter(center);
    group.position.x -= center.x;
    group.position.z -= center.z;
    group.position.y -= box.min.y;
    group.updateMatrixWorld(true);
  }
}

export function applyMaterialEdit(group: THREE.Group, params: ThreeAssetParams): void {
  const preset = MATERIAL_PRESETS.find((p) => p.id === params.materialPreset);
  const hasCustomColor = params.materialPreset !== "auto";

  // Remove old optional accents
  ["Accent_Pedestal", "Accent_HaloRing"].forEach((name) => {
    const existing = group.getObjectByName(name);
    if (existing) {
      disposeObject3D(existing);
      group.remove(existing);
    }
  });

  let refTex: THREE.Texture | null = null;
  if (params.referenceTextureDataUrl && canUseCanvas()) {
    const img = new Image();
    img.src = params.referenceTextureDataUrl;
    refTex = new THREE.Texture(img);
    refTex.wrapS = THREE.RepeatWrapping;
    refTex.wrapT = THREE.RepeatWrapping;
    refTex.colorSpace = THREE.SRGBColorSpace;
    img.onload = () => {
      if (refTex) refTex.needsUpdate = true;
    };
  }

  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (
      (obj.name.startsWith("ImageRelief_FrontShell") ||
        obj.name.startsWith("ImageRelief_BackShell") ||
        obj.name === "Angel_ArtworkHoloProjection") &&
      params.materialPreset === "auto"
    )
      return;
    const mat = obj.material;
    if (!(mat instanceof THREE.MeshPhysicalMaterial)) return;
    const role = String(mat.userData.role || "primary");

    if (params.emissiveTrim === false && role === "trim" && mat.emissiveIntensity > 0.3) {
      mat.emissiveIntensity = 0;
    }

    if (hasCustomColor && preset && (role === "primary" || role === "secondary")) {
      const targetHex = params.colorHex || preset.color;
      mat.color.set(role === "secondary" ? new THREE.Color(targetHex).multiplyScalar(0.72) : targetHex);
      mat.roughness = params.roughness;
      mat.metalness = params.metalness;
      mat.clearcoat = preset.clearcoat ?? 0.15;
      mat.transmission = preset.transmission ?? 0;
      mat.thickness = preset.transmission ? 0.6 : 0;
      if (preset.emissive && params.emissiveTrim) {
        mat.emissive.set(preset.emissive);
        mat.emissiveIntensity = preset.emissiveIntensity ?? 0.7;
      } else if (role === "primary") {
        mat.emissive.set(0x000000);
        mat.emissiveIntensity = 0;
      }
      if (refTex) {
        mat.map = refTex;
      } else if (preset.textureKind) {
        const tex = makeCanvasTexture(preset.textureKind, targetHex, false);
        if (tex) mat.map = tex;
        const bump = makeCanvasTexture(preset.textureKind, targetHex, true);
        if (bump) {
          mat.bumpMap = bump;
          mat.bumpScale = 0.02;
        }
      }
      mat.needsUpdate = true;
    } else if (refTex && role === "primary") {
      mat.map = refTex;
      mat.needsUpdate = true;
    }
  });

  // Add optional pedestal / halo ring accents
  if (params.pedestal) {
    const pedMat = makeMat({ color: "#111827", roughness: 0.25, metalness: 0.75, textureKind: "stone", role: "accent" });
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.35, 0.26, 48), pedMat);
    ped.name = "Accent_Pedestal";
    ped.position.set(0, -0.13, 0);
    ped.receiveShadow = true;
    ped.castShadow = true;
    group.add(ped);
  }
  if (params.haloRing) {
    const haloMat = makeMat({
      color: "#38bdf8",
      emissive: "#0ea5e9",
      emissiveIntensity: 1.2,
      roughness: 0.15,
      metalness: 0.8,
      role: "trim",
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.035, 12, 64), haloMat);
    ring.name = "Accent_HaloRing";
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.08, 0);
    group.add(ring);
  }

  group.scale.set(params.scaleX, params.scaleY, params.scaleZ);
  groundGroupBottomCenter(group);
}

export function computeAssetStats(
  group: THREE.Group,
  animations: THREE.AnimationClip[] = []
): ThreeAssetStats {
  let vertices = 0;
  let triangles = 0;
  let meshCount = 0;
  const materials = new Set<string>();
  const textures = new Set<string>();
  const partNames: string[] = [];

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount += 1;
      if (obj.name) partNames.push(obj.name);
      const geo = obj.geometry;
      if (geo) {
        const pos = geo.attributes.position;
        if (pos) vertices += pos.count;
        if (geo.index) triangles += Math.floor(geo.index.count / 3);
        else if (pos) triangles += Math.floor(pos.count / 3);
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        materials.add(m.uuid);
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) textures.add(std.map.uuid);
        if (std.bumpMap) textures.add(std.bumpMap.uuid);
        if (std.normalMap) textures.add(std.normalMap.uuid);
      });
    }
  });

  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) box.getSize(size);

  return {
    vertices,
    triangles,
    meshCount,
    materialCount: materials.size,
    textureCount: textures.size,
    animationCount: animations.length,
    partNames: partNames.slice(0, 40),
    boundingSize: {
      x: Number(size.x.toFixed(2)),
      y: Number(size.y.toFixed(2)),
      z: Number(size.z.toFixed(2)),
    },
  };
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.alphaMap?.dispose();
        std.bumpMap?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        m.dispose();
      });
    }
  });
}

export async function buildParametric3DAsset(params: ThreeAssetParams): Promise<BuiltThreeAsset> {
  let built: { group: THREE.Group; animations: THREE.AnimationClip[] };
  switch (params.archetype) {
    case "eagle":
      built = buildEagle(params.detailLevel, params.wingSpan);
      break;
    case "dragon":
      built = buildDragon(params.detailLevel, params.wingSpan);
      break;
    case "character":
      built = buildCharacter(params.detailLevel);
      break;
    case "robot":
      built = buildRobot(params.detailLevel);
      break;
    case "car":
      built = buildCar(params.detailLevel);
      break;
    case "spaceship":
      built = buildSpaceship(params.detailLevel, params.wingSpan);
      break;
    case "chair":
      built = buildChair();
      break;
    case "table":
      built = buildTable();
      break;
    case "building":
      built = buildBuilding();
      break;
    case "sword":
      built = buildSword();
      break;
    case "tree":
      built = buildTree();
      break;
    case "lamp":
      built = buildLamp();
      break;
    case "crystal":
      built = buildCrystal();
      break;
    case "angel-hologram":
      built = await buildAngelHologram(
        params.detailLevel,
        params.sourceImageDataUrl,
        params.normalMapDataUrl
      );
      break;
    case "image-relief":
      built = await buildImageRelief(params.sourceImageDataUrl, params.normalMapDataUrl);
      break;
    default:
      built = buildEagle(params.detailLevel, params.wingSpan);
  }

  applyMaterialEdit(built.group, params);
  const label = THREE_ARCHETYPES.find((a) => a.id === params.archetype)?.label ?? params.archetype;
  return {
    group: built.group,
    animations: built.animations,
    stats: computeAssetStats(built.group, built.animations),
    archetype: params.archetype,
    title: params.prompt?.trim() ? params.prompt.trim().slice(0, 60) : `AETHER ${label}`,
  };
}

export async function exportObject3D(
  object: THREE.Object3D,
  format: ThreeExportFormat,
  animations: THREE.AnimationClip[] = []
): Promise<{ blob: Blob; extension: ThreeExportFormat; mimeType: string; sizeBytes: number; base64: string }> {
  let blob: Blob;
  let mimeType = "application/octet-stream";

  if (format === "glb") {
    const exporter = new GLTFExporter();
    const result = await exporter.parseAsync(object, {
      binary: true,
      animations,
    });
    if (!(result instanceof ArrayBuffer)) {
      throw new Error("GLB binary export did not return an ArrayBuffer.");
    }
    blob = new Blob([result], { type: "model/gltf-binary" });
    mimeType = "model/gltf-binary";
  } else if (format === "gltf") {
    const exporter = new GLTFExporter();
    const result = await exporter.parseAsync(object, {
      binary: false,
      animations,
    });
    const json = JSON.stringify(result, null, 2);
    blob = new Blob([json], { type: "model/gltf+json" });
    mimeType = "model/gltf+json";
  } else if (format === "obj") {
    const exporter = new OBJExporter();
    const objText = exporter.parse(object);
    blob = new Blob([objText], { type: "text/plain" });
    mimeType = "text/plain";
  } else {
    const exporter = new STLExporter();
    const stlBin = exporter.parse(object, { binary: true });
    blob = new Blob([stlBin], { type: "model/stl" });
    mimeType = "model/stl";
  }

  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const base64 = btoa(binary);

  return {
    blob,
    extension: format,
    mimeType,
    sizeBytes: blob.size,
    base64,
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function saveExportedAssetToServer(payload: {
  title: string;
  prompt: string;
  format: ThreeExportFormat;
  base64: string;
  providerUsed: string;
  modelUsed: string;
  isProceduralFallback: boolean;
  archetype?: string;
  polyCount?: number;
  vertexCount?: number;
  hasAnimation?: boolean;
  metadata?: Record<string, unknown>;
}): Promise<{ id: string; fileUrl: string; sizeBytes: number } | null> {
  const normalizedProvider =
    payload.providerUsed === "meshy-api" || payload.providerUsed === "tripo-api"
      ? payload.providerUsed
      : "procedural-3d";
  const resp = await fetch("/api/creative/assets/3d", {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      title: payload.title,
      prompt: payload.prompt,
      format: payload.format,
      base64Data: payload.base64,
      archetype: payload.archetype,
      polyCount: payload.polyCount,
      vertexCount: payload.vertexCount,
      hasAnimation: payload.hasAnimation,
      providerUsed: normalizedProvider,
      modelUsed: payload.modelUsed,
      metadata: payload.metadata,
    }),
  });
  if (!resp.ok) {
    const err = (await resp.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || "Failed to save 3D asset to library.");
  }
  const data = (await resp.json()) as {
    asset?: { id: string; fileUrl: string; sizeBytes: number };
  };
  return data.asset ?? null;
}
