export interface MeshValidationReport {
  ok: boolean;
  format: "glb" | "obj" | "stl" | "unknown";
  bytes: number;
  verticesCount: number;
  facesCount: number;
  normalsCount: number;
  uvsCount: number;
  gltfVersion?: number;
  jsonChunkBytes?: number;
  binaryChunkBytes?: number;
  boundingBox?: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  warnings: string[];
  error?: string;
}

export function validate3DMeshBuffer(buf: Buffer, fileName = ""): MeshValidationReport {
  const ext = fileName.toLowerCase().split(".").pop() || "";
  const warnings: string[] = [];

  if (!buf || buf.length === 0) {
    return {
      ok: false,
      format: "unknown",
      bytes: 0,
      verticesCount: 0,
      facesCount: 0,
      normalsCount: 0,
      uvsCount: 0,
      warnings: [],
      error: "Empty 3D asset buffer.",
    };
  }

  // GLB (glTF 2.0 binary magic: 0x46546C67 = "glTF")
  if (ext === "glb" || (buf.length >= 12 && buf.readUInt32LE(0) === 0x46546c67)) {
    if (buf.length < 20) {
      return {
        ok: false,
        format: "glb",
        bytes: buf.length,
        verticesCount: 0,
        facesCount: 0,
        normalsCount: 0,
        uvsCount: 0,
        warnings,
        error: "Truncated GLB header.",
      };
    }
    const version = buf.readUInt32LE(4);
    const totalLen = buf.readUInt32LE(8);
    if (totalLen !== buf.length) {
      warnings.push(`Declared GLB length (${totalLen}) differs from actual bytes (${buf.length}).`);
    }
    let offset = 12;
    let jsonChunkBytes = 0;
    let binaryChunkBytes = 0;
    let verticesCount = 0;
    let facesCount = 0;
    while (offset + 8 <= buf.length) {
      const chunkLen = buf.readUInt32LE(offset);
      const chunkType = buf.readUInt32LE(offset + 4);
      offset += 8;
      if (chunkType === 0x4e4f534a && offset + chunkLen <= buf.length) {
        jsonChunkBytes = chunkLen;
        try {
          const gltf = JSON.parse(buf.subarray(offset, offset + chunkLen).toString("utf8")) as {
            accessors?: Array<{ count?: number }>;
            meshes?: Array<{ primitives?: Array<{ attributes?: { POSITION?: number }; indices?: number }> }>;
          };
          const acc = gltf.accessors || [];
          for (const m of gltf.meshes || []) {
            for (const p of m.primitives || []) {
              if (typeof p.attributes?.POSITION === "number" && acc[p.attributes.POSITION]?.count) {
                verticesCount += Number(acc[p.attributes.POSITION].count);
              }
              if (typeof p.indices === "number" && acc[p.indices]?.count) {
                facesCount += Math.floor(Number(acc[p.indices].count) / 3);
              }
            }
          }
        } catch {
          warnings.push("GLB JSON chunk could not be parsed cleanly.");
        }
      } else if (chunkType === 0x004e4942) {
        binaryChunkBytes += chunkLen;
      }
      offset += chunkLen;
    }
    return {
      ok: version === 2 && jsonChunkBytes > 0,
      format: "glb",
      bytes: buf.length,
      verticesCount,
      facesCount,
      normalsCount: 0,
      uvsCount: 0,
      gltfVersion: version,
      jsonChunkBytes,
      binaryChunkBytes,
      warnings,
    };
  }

  // OBJ text parser
  const headText = buf.subarray(0, Math.min(buf.length, 4096)).toString("utf8");
  if (ext === "obj" || /^v\s+-?\d/m.test(headText)) {
    const text = buf.toString("utf8");
    let verticesCount = 0;
    let facesCount = 0;
    let normalsCount = 0;
    let uvsCount = 0;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (t.startsWith("v ")) {
        const parts = t.split(/\s+/);
        if (parts.length >= 4) {
          const x = Number(parts[1]);
          const y = Number(parts[2]);
          const z = Number(parts[3]);
          if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
            verticesCount += 1;
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
          }
        }
      } else if (t.startsWith("vn ")) {
        normalsCount += 1;
      } else if (t.startsWith("vt ")) {
        uvsCount += 1;
      } else if (t.startsWith("f ")) {
        const verts = t.split(/\s+/).slice(1).filter(Boolean);
        if (verts.length >= 3) facesCount += verts.length - 2;
      }
    }
    if (verticesCount === 0) warnings.push("No valid vertex lines ('v x y z') found.");
    if (facesCount === 0) warnings.push("No triangle/polygon face lines ('f ...') found.");
    const bb =
      Number.isFinite(minX) && Number.isFinite(maxX)
        ? {
            min: [round4(minX), round4(minY), round4(minZ)] as [number, number, number],
            max: [round4(maxX), round4(maxY), round4(maxZ)] as [number, number, number],
            size: [round4(maxX - minX), round4(maxY - minY), round4(maxZ - minZ)] as [number, number, number],
          }
        : undefined;
    return {
      ok: verticesCount > 0 && facesCount > 0,
      format: "obj",
      bytes: buf.length,
      verticesCount,
      facesCount,
      normalsCount,
      uvsCount,
      boundingBox: bb,
      warnings,
    };
  }

  // Binary STL validation
  if (ext === "stl" && buf.length >= 84) {
    const triCount = buf.readUInt32LE(80);
    const expected = 84 + triCount * 50;
    if (expected === buf.length) {
      return {
        ok: true,
        format: "stl",
        bytes: buf.length,
        verticesCount: triCount * 3,
        facesCount: triCount,
        normalsCount: triCount,
        uvsCount: 0,
        warnings,
      };
    }
    // ASCII STL fallback check
    const ascii = buf.toString("utf8");
    const facets = (ascii.match(/\bfacet\s+normal\b/gi) || []).length;
    if (facets > 0) {
      return {
        ok: true,
        format: "stl",
        bytes: buf.length,
        verticesCount: facets * 3,
        facesCount: facets,
        normalsCount: facets,
        uvsCount: 0,
        warnings,
      };
    }
  }

  return {
    ok: false,
    format: "unknown",
    bytes: buf.length,
    verticesCount: 0,
    facesCount: 0,
    normalsCount: 0,
    uvsCount: 0,
    warnings,
    error: "Unsupported 3D mesh format. Supported: GLB (glTF 2.0), OBJ, STL.",
  };
}

export function exportVerticesToObj(params: {
  name?: string;
  vertices: Array<[number, number, number]>;
  faces: Array<[number, number, number]>;
}): string {
  const safeName = String(params.name || "aether_mesh").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
  const lines = [`# Exported by AETHER 3D Validator & Exporter`, `o ${safeName}`];
  for (const [x, y, z] of params.vertices) {
    lines.push(`v ${Number(x).toFixed(5)} ${Number(y).toFixed(5)} ${Number(z).toFixed(5)}`);
  }
  for (const [a, b, c] of params.faces) {
    lines.push(`f ${Math.trunc(a) + 1} ${Math.trunc(b) + 1} ${Math.trunc(c) + 1}`);
  }
  return lines.join("\n") + "\n";
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
