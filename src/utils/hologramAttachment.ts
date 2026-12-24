import { useEffect, useState } from "react";
import type { MaterialPresetId, ThreeArchetypeId } from "./threeAssetGenerator";
import {
  ATTACHED_ANGEL_COLOR_URL,
  ATTACHED_ANGEL_NORMAL_URL,
} from "./imageTo3dAnalyzer";

export interface AerisHologramAttachment {
  id: string;
  name: string;
  sourceType: "angel-hologram" | "procedural" | "image-to-3d" | "glb";
  archetype: ThreeArchetypeId;
  sourceImageUrl?: string;
  normalMapUrl?: string;
  modelFileUrl?: string;
  materialPreset: MaterialPresetId;
  colorHex: string;
  conversionMethod: string;
  honestNote: string;
  scale: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  rotationSpeed: number;
  opacity: number;
  holoTint: string;
  enabled: boolean;
  updatedAt: number;
}

const STORAGE_KEY = "aether-aeris-holo-attachment-v1";
const CHANGE_EVENT = "aether-aeris-holo-attachment-change";

/**
 * Default companion 3D hologram permanently attached beside AERIS on first load,
 * converted from the user's attached gothic celestial angel artwork + 3D normal map.
 */
export const DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT: AerisHologramAttachment = {
  id: "celestial-angel-default-v1",
  name: "Celestial Angel Hologram",
  sourceType: "angel-hologram",
  archetype: "angel-hologram",
  sourceImageUrl: ATTACHED_ANGEL_COLOR_URL,
  normalMapUrl: ATTACHED_ANGEL_NORMAL_URL,
  materialPreset: "auto",
  colorHex: "#7dd3fc",
  conversionMethod: "Local Multi-Part 3D Sculpture + Projected Artwork & Normal Map",
  honestNote:
    "Procedural multi-part 3D angel sculpture (articulated feathered wings, multi-ring diamond halo, sculpted figure, layered flowing gown, sapphire crystals) paired with the attached artwork & normal map. Approximation, not full neural photogrammetry.",
  scale: 0.72,
  offsetX: 1.52,
  offsetY: 0.06,
  offsetZ: -0.18,
  rotationSpeed: 0.34,
  opacity: 0.9,
  holoTint: "#38bdf8",
  enabled: true,
  updatedAt: 0,
};

function sanitizeAttachment(raw: unknown): AerisHologramAttachment | null | "removed" {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.removed === true) return "removed";
  if (typeof obj.id !== "string" || typeof obj.archetype !== "string") return null;

  const num = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.max(min, Math.min(max, v))
      : fallback;

  return {
    id: obj.id,
    name: typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : "Attached 3D Hologram",
    sourceType:
      obj.sourceType === "angel-hologram" ||
      obj.sourceType === "procedural" ||
      obj.sourceType === "image-to-3d" ||
      obj.sourceType === "glb"
        ? obj.sourceType
        : "procedural",
    archetype: obj.archetype as ThreeArchetypeId,
    sourceImageUrl: typeof obj.sourceImageUrl === "string" ? obj.sourceImageUrl : undefined,
    normalMapUrl: typeof obj.normalMapUrl === "string" ? obj.normalMapUrl : undefined,
    modelFileUrl: typeof obj.modelFileUrl === "string" ? obj.modelFileUrl : undefined,
    materialPreset:
      typeof obj.materialPreset === "string"
        ? (obj.materialPreset as MaterialPresetId)
        : "auto",
    colorHex: typeof obj.colorHex === "string" ? obj.colorHex : "#7dd3fc",
    conversionMethod:
      typeof obj.conversionMethod === "string"
        ? obj.conversionMethod
        : "Local Procedural PBR / Volumetric 3D",
    honestNote:
      typeof obj.honestNote === "string"
        ? obj.honestNote
        : "Local 3D geometry approximation rendered with holographic shaders.",
    scale: num(obj.scale, 0.72, 0.25, 1.8),
    offsetX: num(obj.offsetX, 1.52, -2.6, 2.6),
    offsetY: num(obj.offsetY, 0.06, -1.2, 1.6),
    offsetZ: num(obj.offsetZ, -0.18, -2.2, 1.8),
    rotationSpeed: num(obj.rotationSpeed, 0.34, 0, 2.0),
    opacity: num(obj.opacity, 0.9, 0.2, 1.0),
    holoTint: typeof obj.holoTint === "string" ? obj.holoTint : "#38bdf8",
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : true,
    updatedAt: typeof obj.updatedAt === "number" ? obj.updatedAt : Date.now(),
  };
}

export function loadAerisHologramAttachment(): AerisHologramAttachment | null {
  if (typeof window === "undefined") return DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT;
    const parsed = sanitizeAttachment(JSON.parse(raw));
    if (parsed === "removed") return null;
    return parsed ?? DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT;
  } catch {
    return DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT;
  }
}

export function saveAerisHologramAttachment(
  attachment: AerisHologramAttachment,
  syncServer = true
): void {
  const stamped: AerisHologramAttachment = {
    ...attachment,
    updatedAt: Date.now(),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stamped));
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: stamped }));
    } catch {
      // Ignore quota errors (e.g. if a very large data URL was passed)
      const lightCopy: AerisHologramAttachment = {
        ...stamped,
        sourceImageUrl:
          stamped.sourceImageUrl && stamped.sourceImageUrl.length > 200_000
            ? undefined
            : stamped.sourceImageUrl,
        normalMapUrl:
          stamped.normalMapUrl && stamped.normalMapUrl.length > 200_000
            ? undefined
            : stamped.normalMapUrl,
      };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lightCopy));
        window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: lightCopy }));
      } catch {
        // Ignore secondary storage failure
      }
    }
    if (syncServer && typeof fetch === "function") {
      // Avoid sending huge base64 blobs over settings JSON
      const serverPayload = {
        ...stamped,
        sourceImageUrl:
          stamped.sourceImageUrl && stamped.sourceImageUrl.length > 400_000
            ? undefined
            : stamped.sourceImageUrl,
        normalMapUrl:
          stamped.normalMapUrl && stamped.normalMapUrl.length > 400_000
            ? undefined
            : stamped.normalMapUrl,
      };
      void fetch("/api/creative/hologram-attachment", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(serverPayload),
      }).catch(() => {});
    }
  }
}

export function removeAerisHologramAttachment(syncServer = true): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ removed: true, updatedAt: Date.now() })
      );
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: null }));
    } catch {
      // ignore
    }
    if (syncServer && typeof fetch === "function") {
      void fetch("/api/creative/hologram-attachment", { method: "DELETE" }).catch(() => {});
    }
  }
}

export function resetToDefaultAngelHologram(): AerisHologramAttachment {
  const fresh: AerisHologramAttachment = {
    ...DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT,
    updatedAt: Date.now(),
  };
  saveAerisHologramAttachment(fresh, true);
  return fresh;
}

export function useAerisHologramAttachment(): {
  attachment: AerisHologramAttachment | null;
  saveAttachment: (next: AerisHologramAttachment) => void;
  patchAttachment: (partial: Partial<AerisHologramAttachment>) => void;
  removeAttachment: () => void;
  restoreAngelPreset: () => void;
} {
  const [attachment, setAttachment] = useState<AerisHologramAttachment | null>(() =>
    loadAerisHologramAttachment()
  );

  useEffect(() => {
    const onLocalChange = (ev: Event) => {
      const custom = ev as CustomEvent<AerisHologramAttachment | null>;
      setAttachment(custom.detail ?? null);
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY) {
        setAttachment(loadAerisHologramAttachment());
      }
    };
    window.addEventListener(CHANGE_EVENT, onLocalChange);
    window.addEventListener("storage", onStorage);

    // Gently reconcile with server-persisted attachment (only if server has a newer timestamp)
    if (typeof fetch === "function") {
      void fetch("/api/creative/hologram-attachment")
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { attachment?: unknown } | null) => {
          if (!data || !data.attachment) return;
          const remote = sanitizeAttachment(data.attachment);
          const local = loadAerisHologramAttachment();
          if (remote === "removed") {
            const remoteUpdated = (data.attachment as { updatedAt?: number }).updatedAt ?? 0;
            if (!local || remoteUpdated > local.updatedAt) {
              setAttachment(null);
            }
            return;
          }
          if (remote && (!local || remote.updatedAt > local.updatedAt)) {
            setAttachment(remote);
            try {
              window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remote));
            } catch {
              // ignore
            }
          }
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener(CHANGE_EVENT, onLocalChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const saveAttachment = (next: AerisHologramAttachment) => {
    setAttachment({ ...next, updatedAt: Date.now() });
    saveAerisHologramAttachment(next, true);
  };

  const patchAttachment = (partial: Partial<AerisHologramAttachment>) => {
    setAttachment((prev) => {
      const base = prev ?? DEFAULT_ANGEL_HOLOGRAM_ATTACHMENT;
      const merged: AerisHologramAttachment = {
        ...base,
        ...partial,
        updatedAt: Date.now(),
      };
      saveAerisHologramAttachment(merged, true);
      return merged;
    });
  };

  const removeAttachment = () => {
    setAttachment(null);
    removeAerisHologramAttachment(true);
  };

  const restoreAngelPreset = () => {
    const fresh = resetToDefaultAngelHologram();
    setAttachment(fresh);
  };

  return {
    attachment,
    saveAttachment,
    patchAttachment,
    removeAttachment,
    restoreAngelPreset,
  };
}
