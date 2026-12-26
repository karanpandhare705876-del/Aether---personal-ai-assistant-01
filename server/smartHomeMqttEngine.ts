import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { createRequire } from "node:module";
import { Aedes } from "aedes";

const require = createRequire(import.meta.url);

export type SmartHomeEntityType = "light" | "switch" | "sensor" | "fan" | "climate" | "scene";

export interface SmartHomeEntity {
  id: string;
  name: string;
  type: SmartHomeEntityType;
  room: string;
  topic: string;
  state: string;
  attributes?: Record<string, unknown>;
  updatedAt: number;
}

export interface SmartHomeScene {
  id: string;
  name: string;
  description: string;
  actions: Array<{ entityId: string; state: string }>;
}

export interface MqttLogEntry {
  timestamp: number;
  level: "info" | "warn" | "error";
  message: string;
}

export interface SmartHomeMqttStatus {
  installed: boolean;
  version: string;
  license: string;
  repository: string;
  running: boolean;
  host: string;
  port: number | null;
  connectedClients: number;
  messagesProcessed: number;
  entitiesCount: number;
  scenesCount: number;
  startedAt: number | null;
  lastError: string | null;
}

interface PersistedSmartHomeState {
  entities: SmartHomeEntity[];
  scenes: SmartHomeScene[];
}

let broker: Awaited<ReturnType<typeof Aedes.createBroker>> | null = null;
let tcpServer: net.Server | null = null;
let boundPort: number | null = null;
let startedAt: number | null = null;
let lastError: string | null = null;
let messagesProcessed = 0;
const logs: MqttLogEntry[] = [];
const MAX_LOGS = 120;

function pushLog(level: MqttLogEntry["level"], message: string): void {
  logs.push({ timestamp: Date.now(), level, message: String(message).slice(0, 400) });
  if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
}

function getStatePath(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(baseDir, "smart-home-state.json");
}

function defaultState(): PersistedSmartHomeState {
  const now = Date.now();
  return {
    entities: [
      {
        id: "light_desk",
        name: "Desk Light",
        type: "light",
        room: "Workspace",
        topic: "aether/home/light_desk/state",
        state: "OFF",
        updatedAt: now,
      },
      {
        id: "switch_fan",
        name: "Room Fan",
        type: "fan",
        room: "Workspace",
        topic: "aether/home/switch_fan/state",
        state: "OFF",
        updatedAt: now,
      },
      {
        id: "sensor_room_temp",
        name: "Room Temperature",
        type: "sensor",
        room: "Workspace",
        topic: "aether/home/sensor_room_temp/state",
        state: "24°C",
        updatedAt: now,
      },
    ],
    scenes: [
      {
        id: "scene_focus",
        name: "Focus Mode",
        description: "Turn on desk light and workspace fan locally via MQTT.",
        actions: [
          { entityId: "light_desk", state: "ON" },
          { entityId: "switch_fan", state: "ON" },
        ],
      },
      {
        id: "scene_night",
        name: "Night / Sleep",
        description: "Turn off desk light and fan locally.",
        actions: [
          { entityId: "light_desk", state: "OFF" },
          { entityId: "switch_fan", state: "OFF" },
        ],
      },
    ],
  };
}

function readState(): PersistedSmartHomeState {
  const fp = getStatePath();
  try {
    if (!fs.existsSync(fp)) {
      const def = defaultState();
      writeState(def);
      return def;
    }
    const raw = JSON.parse(fs.readFileSync(fp, "utf8")) as Partial<PersistedSmartHomeState>;
    return {
      entities: Array.isArray(raw.entities) ? raw.entities : defaultState().entities,
      scenes: Array.isArray(raw.scenes) ? raw.scenes : defaultState().scenes,
    };
  } catch {
    return defaultState();
  }
}

function writeState(state: PersistedSmartHomeState): void {
  const fp = getStatePath();
  const dir = path.dirname(fp);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fp, JSON.stringify(state, null, 2), "utf8");
}

export function getAedesPackageInfo(): { installed: boolean; version: string; license: string } {
  try {
    const pkgPath = path.resolve(process.cwd(), "node_modules", "aedes", "package.json");
    if (!fs.existsSync(pkgPath)) {
      return { installed: false, version: "not-installed", license: "MIT" };
    }
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { version?: string; license?: string };
    return {
      installed: true,
      version: pkg.version || "unknown",
      license: pkg.license || "MIT",
    };
  } catch {
    return { installed: false, version: "not-installed", license: "MIT" };
  }
}

function listenOnPort(server: net.Server, host: string, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.removeListener("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener("error", onError);
      const addr = server.address();
      resolve(addr && typeof addr === "object" ? addr.port : port);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

export async function startMqttEngine(
  preferredPort?: number
): Promise<{ ok: boolean; port?: number; error?: string }> {
  if (broker && tcpServer && boundPort !== null) {
    return { ok: true, port: boundPort };
  }
  try {
    const created = await Aedes.createBroker();
    created.on("publish", (packet) => {
      if (packet.topic.startsWith("$SYS/")) return;
      messagesProcessed += 1;
      const payloadStr = packet.payload.toString("utf8").slice(0, 120);
      pushLog("info", `MQTT ${packet.topic} => ${payloadStr}`);

      // Sync state for known local smart-home entities
      const state = readState();
      const matched = state.entities.find((e) => e.topic === packet.topic);
      if (matched) {
        matched.state = payloadStr;
        matched.updatedAt = Date.now();
        writeState(state);
      }
    });

    created.on("clientError", (_client, err) => {
      pushLog("warn", `MQTT client error: ${err.message}`);
    });

    const srv = net.createServer(created.handle);
    const host = "127.0.0.1";
    const desired = preferredPort ?? Number(process.env.AETHER_MQTT_PORT ?? 1883);
    let actualPort: number;
    try {
      actualPort = await listenOnPort(srv, host, desired);
    } catch {
      actualPort = await listenOnPort(srv, host, 0);
    }

    broker = created;
    tcpServer = srv;
    boundPort = actualPort;
    startedAt = Date.now();
    lastError = null;
    pushLog("info", `Embedded Aedes MQTT broker listening on mqtt://${host}:${actualPort} (local-only, offline-ready).`);
    return { ok: true, port: actualPort };
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    pushLog("error", `Failed to start embedded MQTT broker: ${lastError}`);
    return { ok: false, error: lastError };
  }
}

export async function stopMqttEngine(): Promise<{ ok: boolean }> {
  try {
    if (tcpServer) {
      await new Promise<void>((resolve) => tcpServer?.close(() => resolve()));
      tcpServer = null;
    }
    if (broker) {
      await new Promise<void>((resolve) => broker?.close(() => resolve()));
      broker = null;
    }
    boundPort = null;
    startedAt = null;
    pushLog("info", "Embedded Aedes MQTT broker stopped.");
    return { ok: true };
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    return { ok: false };
  }
}

export async function publishLocalMqtt(
  topic: string,
  payload: string | Record<string, unknown>
): Promise<{ ok: boolean; topic?: string; error?: string }> {
  const cleanTopic = String(topic || "").trim();
  if (!cleanTopic || cleanTopic.length > 160 || /[\r\n\0]/.test(cleanTopic)) {
    return { ok: false, error: "Invalid MQTT topic." };
  }
  if (!broker) {
    const started = await startMqttEngine();
    if (!started.ok || !broker) {
      return { ok: false, error: started.error || "Local MQTT broker unavailable." };
    }
  }
  const encoded =
    typeof payload === "string" ? payload : JSON.stringify(payload ?? {});
  return new Promise((resolve) => {
    broker!.publish(
      {
        cmd: "publish",
        topic: cleanTopic,
        payload: Buffer.from(encoded, "utf8"),
        qos: 0,
        dup: false,
        retain: true,
      },
      (err) => {
        if (err) {
          pushLog("error", `MQTT publish failed (${cleanTopic}): ${err.message}`);
          resolve({ ok: false, error: err.message });
        } else {
          resolve({ ok: true, topic: cleanTopic });
        }
      }
    );
  });
}

export function listSmartHomeEntities(): SmartHomeEntity[] {
  return readState().entities;
}

export function upsertSmartHomeEntity(input: {
  id?: string;
  name: string;
  type: SmartHomeEntityType;
  room?: string;
  topic?: string;
  state?: string;
}): SmartHomeEntity {
  const state = readState();
  const safeId = (input.id || input.name)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || `entity_${crypto.randomBytes(3).toString("hex")}`;
  const topic =
    input.topic?.trim() || `aether/home/${safeId}/state`;
  const existing = state.entities.find((e) => e.id === safeId);
  const next: SmartHomeEntity = {
    id: safeId,
    name: String(input.name || safeId).trim().slice(0, 64),
    type: input.type || "switch",
    room: String(input.room || "Home").trim().slice(0, 40),
    topic,
    state: String(input.state ?? existing?.state ?? "OFF").slice(0, 80),
    updatedAt: Date.now(),
  };
  if (existing) {
    Object.assign(existing, next);
  } else {
    state.entities.push(next);
  }
  writeState(state);
  return next;
}

export function deleteSmartHomeEntity(entityId: string): boolean {
  const state = readState();
  const prev = state.entities.length;
  state.entities = state.entities.filter((e) => e.id !== entityId.trim());
  if (state.entities.length === prev) return false;
  writeState(state);
  return true;
}

export async function setSmartHomeEntityState(
  entityId: string,
  desiredState?: string
): Promise<{ ok: boolean; entity?: SmartHomeEntity; error?: string }> {
  const state = readState();
  const entity = state.entities.find((e) => e.id === entityId.trim());
  if (!entity) return { ok: false, error: "Entity not found." };
  const nextState =
    desiredState !== undefined
      ? String(desiredState).slice(0, 80)
      : entity.state === "ON"
      ? "OFF"
      : "ON";
  entity.state = nextState;
  entity.updatedAt = Date.now();
  writeState(state);
  const pub = await publishLocalMqtt(entity.topic, nextState);
  if (!pub.ok) {
    return { ok: false, entity, error: pub.error };
  }
  return { ok: true, entity };
}

export function listSmartHomeScenes(): SmartHomeScene[] {
  return readState().scenes;
}

export async function runSmartHomeScene(
  sceneId: string
): Promise<{ ok: boolean; scene?: SmartHomeScene; updated: number; error?: string }> {
  const state = readState();
  const scene = state.scenes.find((s) => s.id === sceneId.trim());
  if (!scene) return { ok: false, updated: 0, error: "Scene not found." };
  let updated = 0;
  for (const act of scene.actions) {
    const res = await setSmartHomeEntityState(act.entityId, act.state);
    if (res.ok) updated += 1;
  }
  pushLog("info", `Scene "${scene.name}" executed locally (${updated}/${scene.actions.length} entities updated).`);
  return { ok: true, scene, updated };
}

export function getMqttEngineStatus(): SmartHomeMqttStatus {
  const pkg = getAedesPackageInfo();
  const state = readState();
  return {
    installed: pkg.installed,
    version: pkg.version,
    license: pkg.license,
    repository: "https://github.com/moscajs/aedes",
    running: Boolean(broker && tcpServer),
    host: "127.0.0.1",
    port: boundPort,
    connectedClients: broker ? broker.connectedClients : 0,
    messagesProcessed,
    entitiesCount: state.entities.length,
    scenesCount: state.scenes.length,
    startedAt,
    lastError,
  };
}

export function getMqttEngineLogs(limit = 50): MqttLogEntry[] {
  return logs.slice(-Math.max(1, Math.min(MAX_LOGS, limit))).reverse();
}
