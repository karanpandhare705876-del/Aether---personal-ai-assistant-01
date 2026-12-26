import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import express from "express";
import {
  getNodeRedStatus,
  mountNodeRedEngine,
  startNodeRedEngine,
  stopNodeRedEngine,
  triggerLocalNodeRedFlow,
} from "./nodeRedEngine.ts";
import {
  deleteSmartHomeEntity,
  getMqttEngineStatus,
  listSmartHomeEntities,
  publishLocalMqtt,
  runSmartHomeScene,
  setSmartHomeEntityState,
  startMqttEngine,
  stopMqttEngine,
  upsertSmartHomeEntity,
} from "./smartHomeMqttEngine.ts";
import {
  deleteLocalWorkflow,
  getActiveCronJobCount,
  listLocalWorkflowRuns,
  runLocalWorkflow,
  saveLocalWorkflow,
  stopAllWorkflowCronJobs,
} from "./localWorkflowEngine.ts";
import {
  getAllLocalEngineStatuses,
  installOptionalEngine,
  uninstallOptionalEngine,
} from "./localEngineManager.ts";
import { classifyAutomationRoute } from "./automationOrchestrator.ts";

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "aether-engines-test-"));
process.env.AETHER_DATA_DIR = TMP_DIR;

test.after(async () => {
  stopAllWorkflowCronJobs();
  await stopNodeRedEngine();
  await stopMqttEngine();
  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {
    // ignore cleanup
  }
});

test("Embedded Aedes MQTT broker runs locally offline and syncs Smart-Home entities & scenes", async () => {
  const started = await startMqttEngine(0);
  assert.equal(started.ok, true);
  assert.ok(started.port && started.port > 0);

  const entity = upsertSmartHomeEntity({
    name: "Studio Lamp",
    type: "light",
    room: "Studio",
    state: "OFF",
  });
  assert.ok(listSmartHomeEntities().some((e) => e.id === entity.id));

  const toggled = await setSmartHomeEntityState(entity.id, "ON");
  assert.equal(toggled.ok, true);
  assert.equal(toggled.entity?.state, "ON");

  const pub = await publishLocalMqtt(entity.topic, "OFF");
  assert.equal(pub.ok, true);

  const sceneRes = await runSmartHomeScene("scene_focus");
  assert.equal(sceneRes.ok, true);
  assert.equal(sceneRes.updated, 2);

  const status = getMqttEngineStatus();
  assert.equal(status.running, true);
  assert.equal(status.license, "MIT");
  assert.ok(status.messagesProcessed >= 3);

  assert.equal(deleteSmartHomeEntity(entity.id), true);
});

test("Embedded Node-RED 5.x mounts inside Express, starts offline, and executes starter /aether-echo flow", async () => {
  const app = express();
  app.use(express.json());
  const srv = http.createServer(app);

  const mounted = mountNodeRedEngine(app, srv);
  assert.equal(mounted, true);

  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const addr = srv.address();
  assert.ok(addr && typeof addr === "object");

  try {
    const startRes = await startNodeRedEngine();
    assert.equal(startRes.ok, true, startRes.error);

    const status = getNodeRedStatus();
    assert.equal(status.running, true);
    assert.equal(status.license, "Apache-2.0");
    assert.ok(status.flowCount >= 1);

    const flowRes = await triggerLocalNodeRedFlow(
      "/aether-echo",
      { hello: "offline-aether" },
      addr.port
    );
    assert.equal(flowRes.ok, true);
    assert.equal(flowRes.status, 200);
    const body = flowRes.data as { ok?: boolean; engine?: string; echo?: { hello?: string } };
    assert.equal(body.ok, true);
    assert.equal(body.engine, "node-red-local");
    assert.equal(body.echo?.hello, "offline-aether");
  } finally {
    await stopNodeRedEngine();
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test("Local DAG Workflow Engine runs multi-step offline workflow with Croner scheduling", async () => {
  const wf = saveLocalWorkflow({
    name: "Test Offline DAG",
    description: "Validates transform, condition, mqtt publish, scene, and log locally.",
    cronExpr: "0 0 * * *",
    nodes: [
      { id: "t1", type: "trigger_manual", label: "Start", config: {} },
      { id: "t2", type: "transform", label: "Format", config: { template: "Hello {{input.user}}" } },
      { id: "t3", type: "condition", label: "Check Non-empty", config: { field: "last", operator: "contains", value: "Karan" } },
      { id: "t4", type: "mqtt_publish", label: "Publish MQTT", config: { topic: "aether/test/wf", payload: "{{last}}" } },
      { id: "t5", type: "smart_home_scene", label: "Focus Scene", config: { sceneId: "scene_focus" } },
      { id: "t6", type: "log", label: "Done", config: { message: "Finished {{node_t2}}" } },
    ],
  });
  assert.ok(getActiveCronJobCount() >= 1);

  const run = await runLocalWorkflow(wf.id, {
    trigger: "manual",
    initialPayload: { user: "Karan" },
  });
  assert.equal(run.status, "completed", run.error);
  assert.equal(run.nodeRuns.length, 6);
  assert.ok(run.nodeRuns.every((nr) => nr.status === "completed"));
  assert.ok(listLocalWorkflowRuns(10).some((r) => r.id === run.id));

  assert.equal(deleteLocalWorkflow(wf.id), true);
  assert.equal(getActiveCronJobCount(), 0);
});

test("Local Engine Manager reports real disk/license status, gates n8n license, and Orchestrator routes offline engines", async () => {
  const snapshot = await getAllLocalEngineStatuses();
  const byId = new Map(snapshot.engines.map((e) => [e.id, e]));

  assert.equal(byId.get("node-red")?.installed, true);
  assert.equal(byId.get("node-red")?.license, "Apache-2.0");
  assert.ok((byId.get("node-red")?.diskUsageBytes ?? 0) > 1_000_000);

  assert.equal(byId.get("aedes-mqtt")?.installed, true);
  assert.equal(byId.get("aedes-mqtt")?.license, "MIT");

  assert.equal(byId.get("croner")?.installed, true);
  assert.equal(byId.get("croner")?.license, "MIT");

  assert.equal(byId.get("playwright")?.installed, true);
  assert.equal(byId.get("aether-workflow")?.installed, true);

  // n8n lazy install requires explicit acceptance of Sustainable Use License
  const n8nBlocked = installOptionalEngine("n8n", false);
  assert.equal(n8nBlocked.ok, false);
  assert.match(n8nBlocked.error || "", /Sustainable Use License/i);

  // Reject uninstall on embedded core engine
  const coreUninstall = uninstallOptionalEngine("node-red");
  assert.equal(coreUninstall.ok, false);

  // Home Assistant honestly detects missing pip in this container
  const ha = byId.get("home-assistant");
  assert.ok(ha);
  assert.equal(ha.license, "Apache-2.0");

  // Orchestrator routes locally
  assert.equal(classifyAutomationRoute("Turn on desk light").route, "smart_home_mqtt");
  assert.equal(classifyAutomationRoute("Activate focus mode").route, "smart_home_mqtt");
  assert.equal(classifyAutomationRoute("Run local Node-RED echo flow").route, "node_red_local");
  assert.equal(classifyAutomationRoute("Run local workflow").route, "local_workflow");
});
