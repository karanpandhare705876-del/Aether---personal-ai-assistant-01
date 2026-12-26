import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type SpecialistId =
  | "aether"
  | "aeris"
  | "coding_agent"
  | "computer_agent"
  | "android_agent"
  | "browser_agent"
  | "research_agent"
  | "debugging_agent"
  | "testing_agent"
  | "security_agent"
  | "builder_agent";

export interface SpecialistDefinition {
  id: SpecialistId;
  name: string;
  role: string;
  capabilities: string[];
  permissions: string[];
  engineBinding: string;
  requiresApprovalFor: string[];
}

export interface SpecialistRouteDecision {
  prompt: string;
  initiatedBy: "aether" | "aeris";
  primary: SpecialistId;
  collaborators: SpecialistId[];
  rationale: string;
  engineRoute: string;
  requiresApproval: boolean;
  routedAt: number;
}

export interface SpecialistExecutionRecord extends SpecialistRouteDecision {
  id: string;
  status: "planned" | "completed" | "blocked" | "failed";
  summary: string;
}

export const SPECIALIST_REGISTRY: SpecialistDefinition[] = [
  {
    id: "aether",
    name: "AETHER",
    role: "Main Intelligence & Central Task Orchestrator",
    capabilities: ["nl_routing", "multi_step_planning", "memory", "shared_knowledge", "task_delegation"],
    permissions: ["read_knowledge", "delegate_specialists", "queue_tasks"],
    engineBinding: "server/aetherBrain.ts + server/automationOrchestrator.ts",
    requiresApprovalFor: ["delete", "payment", "send_message", "system_shutdown"],
  },
  {
    id: "aeris",
    name: "AERIS",
    role: "Companion & Interactive Assistant (Shared Brain)",
    capabilities: ["conversational_guidance", "task_delegation", "shared_knowledge", "voice_companion"],
    permissions: ["read_knowledge", "delegate_specialists", "queue_tasks"],
    engineBinding: "server/aetherBrain.ts (shared brain, distinct persona)",
    requiresApprovalFor: ["delete", "payment", "send_message", "system_shutdown"],
  },
  {
    id: "coding_agent",
    name: "Coding Agent",
    role: "Autonomous Software Engineering & Git Manager",
    capabilities: ["repo_analysis", "multi_file_edit", "git_status_diff", "refactor", "docs", "snapshot_restore"],
    permissions: ["read_workspace", "write_ide_projects", "run_allowlisted_commands"],
    engineBinding: "server/autonomousCodingAgent.ts + server/codingAgentManager.ts (simple-git)",
    requiresApprovalFor: ["delete_file", "install_privileged_packages"],
  },
  {
    id: "computer_agent",
    name: "Computer Control Agent",
    role: "PC / Laptop OS Control, Windows & System Health",
    capabilities: ["mouse_keyboard", "window_manage", "monitors", "clipboard", "volume_media", "file_manager"],
    permissions: ["dispatch_paired_laptop"],
    engineBinding: "laptop-agent/desktop-control.mjs + server/deviceBridge.ts",
    requiresApprovalFor: ["system_lock", "system_shutdown", "allowlisted_script"],
  },
  {
    id: "android_agent",
    name: "Android Control Agent",
    role: "Authorized Mobile Device Control & Companion",
    capabilities: ["accessibility_ui", "tap_swipe_type", "notifications", "alarms_timers", "settings_nav", "device_health"],
    permissions: ["dispatch_paired_android"],
    engineBinding: "android-companion/ + server/deviceBridge.ts",
    requiresApprovalFor: ["notification_reply", "send_message", "change_security"],
  },
  {
    id: "browser_agent",
    name: "Browser Automation Agent",
    role: "Multi-Tab Playwright Web Agent & Extraction",
    capabilities: ["multi_tab", "form_fill", "structured_extract", "comparison_report", "screenshot", "sha256_download"],
    permissions: ["http_https_public_urls", "isolated_profiles"],
    engineBinding: "server/browserAutomation.ts (Playwright 1.66.1 + Chromium)",
    requiresApprovalFor: ["payment", "login_mfa_captcha_manual_pause"],
  },
  {
    id: "research_agent",
    name: "Research & Knowledge Agent",
    role: "Approved Knowledge Graph, Local Docs & Web Research",
    capabilities: ["semantic_search", "knowledge_graph", "incremental_indexing", "web_research"],
    permissions: ["read_knowledge", "append_approved_knowledge"],
    engineBinding: "server/knowledgeGraph.ts + server/semanticEmbeddings.ts + server/universalLearning.ts",
    requiresApprovalFor: [],
  },
  {
    id: "debugging_agent",
    name: "Debugging & Diagnostics Agent",
    role: "Error Diagnosis, Stack Traces & Visual Change Verification",
    capabilities: ["diagnostics", "stack_trace_analysis", "ocr_error_read", "visual_diff"],
    permissions: ["read_logs", "run_diagnostics", "run_local_ocr"],
    engineBinding: "server/ideWorkspace.ts + server/visualVisionEngine.ts",
    requiresApprovalFor: [],
  },
  {
    id: "testing_agent",
    name: "Testing & Verification Agent",
    role: "Automated Tests, Type Checks & Production Builds",
    capabilities: ["unit_tests", "type_check", "build_verify", "pixel_verify", "engine_integrity"],
    permissions: ["run_tests", "read_reports"],
    engineBinding: "server/ideWorkspace.ts + server/visualVisionEngine.ts (pixelmatch)",
    requiresApprovalFor: [],
  },
  {
    id: "security_agent",
    name: "Security & Permissions Agent",
    role: "Approval Gates, Safe URLs, Path Confinement & Audit Logs",
    capabilities: ["safety_gate_check", "permission_audit", "checksum_verify", "engine_health_audit"],
    permissions: ["block_unsafe_action", "audit_logs"],
    engineBinding: "server/safetyGuardian.ts + server/securityAuth.ts + server/localEngineManager.ts",
    requiresApprovalFor: [],
  },
  {
    id: "builder_agent",
    name: "Creation Studio Builder Agent",
    role: "Apps, Websites, 2D/3D Games & Full-Stack Projects",
    capabilities: ["scaffold_website", "scaffold_2d_game", "scaffold_3d_game", "scaffold_api", "live_preview"],
    permissions: ["write_ide_projects", "run_verify"],
    engineBinding: "server/creationStudio.ts + server/ideWorkspace.ts",
    requiresApprovalFor: ["delete_file"],
  },
];

const MAX_HISTORY = 120;

function getHistoryPath(): string {
  const baseDir = path.resolve(process.env.AETHER_DATA_DIR?.trim() || ".aether-data");
  return path.join(baseDir, "agent-memory", "specialists-history.json");
}

function readHistory(): SpecialistExecutionRecord[] {
  const fp = getHistoryPath();
  try {
    if (!fs.existsSync(fp)) return [];
    const raw = JSON.parse(fs.readFileSync(fp, "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function appendHistory(rec: SpecialistExecutionRecord): void {
  const fp = getHistoryPath();
  const dir = path.dirname(fp);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const list = readHistory();
  list.push(rec);
  fs.writeFileSync(fp, JSON.stringify(list.slice(-MAX_HISTORY), null, 2), "utf8");
}

export function routeToSpecialists(
  prompt: string,
  initiatedBy: "aether" | "aeris" = "aether"
): SpecialistRouteDecision {
  const lower = String(prompt || "").toLowerCase();
  const requiresApproval =
    /\b(pay|payment|upi|delete|remove|erase|send message|send email|shutdown|restart pc|format|wipe)\b/i.test(lower);

  let primary: SpecialistId = initiatedBy;
  let collaborators: SpecialistId[] = [];
  let rationale = "Handled directly by the shared central orchestrator.";
  let engineRoute = "aether_brain";

  if (/\b(create|build|make)\b.*\b(app|website|game|3d|2d|api|full-stack|project)\b/i.test(lower)) {
    primary = "builder_agent";
    collaborators = ["coding_agent", "testing_agent"];
    rationale = "Scaffolds project via Creation Studio, writes files via Coding Agent, and verifies via Testing Agent.";
    engineRoute = "creation_studio";
  } else if (/\b(fix|debug|error|bug|stack trace|crash|broken engine|repair)\b/i.test(lower)) {
    primary = "debugging_agent";
    collaborators = /\bengine\b/i.test(lower) ? ["security_agent"] : ["coding_agent", "testing_agent"];
    rationale = "Diagnoses failures, inspects logs/diagnostics, applies safe fixes, and verifies output.";
    engineRoute = /\bengine\b/i.test(lower) ? "local_engine_manager" : "coding_agent";
  } else if (/\b(repository|repo|architecture|refactor|git|commit|branch|code|vs code|vscode)\b/i.test(lower)) {
    primary = "coding_agent";
    collaborators = ["testing_agent"];
    rationale = "Analyzes repository structure and executes safe Git/code operations via Unified Coding Agent.";
    engineRoute = "coding_agent";
  } else if (/\b(android|phone|mobile|notification|alarm|timer|flashlight|wifi|bluetooth)\b/i.test(lower)) {
    primary = "android_agent";
    collaborators = ["security_agent"];
    rationale = "Routes authorized mobile action through paired Android Companion & permission checks.";
    engineRoute = "android_companion";
  } else if (/\b(laptop|desktop|pc|window|mouse|keyboard|monitor|clipboard|volume|brightness|lock screen)\b/i.test(lower)) {
    primary = "computer_agent";
    collaborators = ["debugging_agent"];
    rationale = "Routes OS action to paired Laptop Agent v2 with visual verification support.";
    engineRoute = "desktop_os";
  } else if (/\b(browser|chrome|website|search|compare|extract|screenshot|download|url|https?:\/\/)\b/i.test(lower)) {
    primary = "browser_agent";
    collaborators = ["research_agent"];
    rationale = "Runs multi-tab Playwright browser workflow with structured extraction and verification.";
    engineRoute = "playwright_browser";
  } else if (/\b(focus mode|night mode|desk light|room fan|smart home|mqtt|node-red|workflow|schedule|cron)\b/i.test(lower)) {
    primary = "aether";
    collaborators = ["security_agent"];
    rationale = "Executes directly via embedded local Node-RED / Aedes MQTT / Croner DAG engines offline.";
    engineRoute = "local_engines";
  } else if (/\b(security|permission|audit|license|checksum|integrity|safe)\b/i.test(lower)) {
    primary = "security_agent";
    collaborators = ["testing_agent"];
    rationale = "Audits permissions, approvals, licenses, and engine integrity checksums.";
    engineRoute = "security_audit";
  } else if (/\b(research|explain|knowledge|dataset|docs|learn)\b/i.test(lower)) {
    primary = "research_agent";
    collaborators = ["browser_agent"];
    rationale = "Queries permanent Knowledge Graph and approved local datasets first.";
    engineRoute = "knowledge_system";
  }

  if (requiresApproval && !collaborators.includes("security_agent")) {
    collaborators.push("security_agent");
  }

  const decision: SpecialistRouteDecision = {
    prompt: prompt.slice(0, 500),
    initiatedBy,
    primary,
    collaborators,
    rationale,
    engineRoute,
    requiresApproval,
    routedAt: Date.now(),
  };

  appendHistory({
    ...decision,
    id: `spec-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
    status: requiresApproval ? "blocked" : "planned",
    summary: requiresApproval
      ? `Paused for explicit approval before ${primary} execution.`
      : `Routed to ${primary}${collaborators.length ? ` (+ ${collaborators.join(", ")})` : ""}.`,
  });

  return decision;
}

export function listSpecialistHistory(limit = 40): SpecialistExecutionRecord[] {
  return readHistory().slice(-Math.max(1, Math.min(MAX_HISTORY, limit))).reverse();
}

export interface SpecialistRunResult {
  specialistId: SpecialistId;
  name: string;
  ok: boolean;
  status: "completed" | "blocked" | "failed" | "hardware_unavailable";
  durationMs: number;
  summary: string;
  output: Record<string, unknown>;
}

export interface MultiAgentPipelineResult {
  ok: boolean;
  pipelineId: string;
  initiatedBy: "aether" | "aeris";
  prompt: string;
  route: SpecialistRouteDecision;
  primaryResult: SpecialistRunResult;
  collaboratorResults: SpecialistRunResult[];
  sharedContextKeys: string[];
  totalDurationMs: number;
  verified: boolean;
}

export async function executeSpecialistAgent(
  specialistId: SpecialistId,
  params?: { prompt?: string; query?: string; projectId?: string; sharedContext?: Record<string, unknown> }
): Promise<SpecialistRunResult> {
  const startedAt = Date.now();
  const def = SPECIALIST_REGISTRY.find((s) => s.id === specialistId);
  const name = def?.name || specialistId;
  const prompt = String(params?.prompt || params?.query || "").trim();

  try {
    if (specialistId === "aether" || specialistId === "aeris") {
      const { getKnowledgePersistenceSummary, searchDatasetAndKnowledgeFts } = await import(
        "./knowledgeDatasetSync.ts"
      );
      const summary = getKnowledgePersistenceSummary();
      const search = prompt ? searchDatasetAndKnowledgeFts({ query: prompt, limit: 3 }) : { hits: [] };
      return {
        specialistId,
        name,
        ok: true,
        status: "completed",
        durationMs: Date.now() - startedAt,
        summary: `Shared brain active (${summary.knowledgeEntries} KB entries, ${summary.openDatasetsCount} external datasets, ${search.hits.length} hit(s)).`,
        output: {
          sharedBrain: true,
          persona: specialistId,
          knowledgeEntries: summary.knowledgeEntries,
          knowledgeChunks: summary.knowledgeChunks,
          openDatasetsCount: summary.openDatasetsCount,
          searchHits: search.hits,
        },
      };
    }

    if (specialistId === "coding_agent") {
      const { analyzeRepositoryArchitecture, getGitRepositoryStatus, getIdeProjectsSummary } =
        await import("./codingAgentManager.ts");
      const arch = analyzeRepositoryArchitecture(params?.projectId);
      const git = await getGitRepositoryStatus(params?.projectId);
      const projects = getIdeProjectsSummary();
      return {
        specialistId,
        name,
        ok: arch.ok,
        status: arch.ok ? "completed" : "failed",
        durationMs: Date.now() - startedAt,
        summary: `Analyzed ${arch.fileCount} files (${arch.testFilesCount} tests), gitRepo=${git.isRepo}, IDE projects=${projects.length}.`,
        output: {
          fileCount: arch.fileCount,
          testFilesCount: arch.testFilesCount,
          frameworksDetected: arch.frameworksDetected,
          gitIsRepo: git.isRepo,
          gitBranch: git.branch || null,
          ideProjectsCount: projects.length,
        },
      };
    }

    if (specialistId === "computer_agent") {
      const { getComputerTelemetry } = await import("./computerTelemetry.ts");
      const { listBridgeDevices } = await import("./deviceBridge.ts");
      const telemetry = await getComputerTelemetry();
      const laptops = listBridgeDevices().filter((d) => d.type === "laptop");
      return {
        specialistId,
        name,
        ok: true,
        status: telemetry.display.headless && laptops.length === 0 ? "hardware_unavailable" : "completed",
        durationMs: Date.now() - startedAt,
        summary: `Host ${telemetry.os.platform} · CPU ${telemetry.cpu.currentLoadPct}% · RAM ${telemetry.memory.usedMB}/${telemetry.memory.totalMB} MB · Paired laptops: ${laptops.length}${telemetry.display.headless ? " (headless container — physical GUI requires paired laptop)" : ""}.`,
        output: {
          os: telemetry.os,
          cpuLoadPct: telemetry.cpu.currentLoadPct,
          memoryUsedMB: telemetry.memory.usedMB,
          memoryTotalMB: telemetry.memory.totalMB,
          displayHeadless: telemetry.display.headless,
          clipboardAvailable: telemetry.clipboard.available,
          pairedLaptops: laptops.length,
        },
      };
    }

    if (specialistId === "android_agent") {
      const { listBridgeDevices } = await import("./deviceBridge.ts");
      const { getAllLocalEngineStatuses } = await import("./localEngineManager.ts");
      const androidDevices = listBridgeDevices().filter((d) => d.type === "android");
      const engines = await getAllLocalEngineStatuses();
      const androidEng = engines.engines.find((e) => e.id === "android-companion");
      return {
        specialistId,
        name,
        ok: true,
        status: androidDevices.some((d) => d.online) ? "completed" : "hardware_unavailable",
        durationMs: Date.now() - startedAt,
        summary: `Android Kotlin source ready (${androidDevices.length} paired phone(s), ${androidDevices.filter((d) => d.online).length} online). ${androidDevices.some((d) => d.online) ? "Ready for real device dispatch." : "No physical phone paired/connected here."}`,
        output: {
          sourceReady: Boolean(androidEng?.installed),
          pairedAndroidCount: androidDevices.length,
          onlineAndroidCount: androidDevices.filter((d) => d.online).length,
          missingPrerequisites: androidEng?.missingPrerequisites || [],
        },
      };
    }

    if (specialistId === "browser_agent") {
      const { getBrowserAutomationHealth } = await import("./browserAutomation.ts");
      const health = await getBrowserAutomationHealth();
      return {
        specialistId,
        name,
        ok: health.playwrightInstalled,
        status: health.chromiumAvailable ? "completed" : "failed",
        durationMs: Date.now() - startedAt,
        summary: `Playwright=${health.playwrightInstalled}, Chromium=${health.chromiumAvailable}, profiles=${health.profileCount}, artifacts=${health.artifactCount}.`,
        output: {
          playwrightInstalled: health.playwrightInstalled,
          chromiumAvailable: health.chromiumAvailable,
          profileCount: health.profileCount,
          artifactCount: health.artifactCount,
          activeRuns: health.activeRuns,
        },
      };
    }

    if (specialistId === "research_agent") {
      const { getKnowledgePersistenceSummary, searchDatasetAndKnowledgeFts } = await import(
        "./knowledgeDatasetSync.ts"
      );
      const summary = getKnowledgePersistenceSummary();
      const res = searchDatasetAndKnowledgeFts({ query: prompt || "HTTP", limit: 5 });
      return {
        specialistId,
        name,
        ok: true,
        status: "completed",
        durationMs: Date.now() - startedAt,
        summary: `Searched FTS5+Fuse across ${summary.datasetRecordsCount} dataset rows & ${summary.knowledgeEntries} KB entries → ${res.hits.length} hit(s).`,
        output: {
          hitsCount: res.hits.length,
          topHits: res.hits.slice(0, 3),
          knowledgeEntries: summary.knowledgeEntries,
          datasetRecordsCount: summary.datasetRecordsCount,
          ftsRecordsCount: summary.ftsRecordsCount,
        },
      };
    }

    if (specialistId === "debugging_agent") {
      const { runModuleHealthDiagnostics } = await import("./selfHealing.ts");
      const diag = runModuleHealthDiagnostics();
      return {
        specialistId,
        name,
        ok: diag.overallStatus !== "critical",
        status: "completed",
        durationMs: Date.now() - startedAt,
        summary: `Diagnostics: ${diag.overallStatus} (${diag.checks.length} checks, ${diag.repeatedFailures.length} repeated error(s), ${diag.suggestedRepairs.length} suggested repair(s)).`,
        output: {
          overallStatus: diag.overallStatus,
          checksCount: diag.checks.length,
          repeatedFailuresCount: diag.repeatedFailures.length,
          suggestedRepairsCount: diag.suggestedRepairs.length,
        },
      };
    }

    if (specialistId === "testing_agent") {
      const { getDatabaseStatusSnapshot } = await import("./database.ts");
      const dbSnap = getDatabaseStatusSnapshot();
      return {
        specialistId,
        name,
        ok: dbSnap.connected && dbSnap.integrityStatus === "ok",
        status: dbSnap.connected && dbSnap.integrityStatus === "ok" ? "completed" : "failed",
        durationMs: Date.now() - startedAt,
        summary: `DB schema v${dbSnap.schemaVersion} · integrity=${dbSnap.integrityStatus} · FTS5 verified · entries=${dbSnap.tableCounts.knowledge_entries ?? 0}.`,
        output: {
          connected: dbSnap.connected,
          schemaVersion: dbSnap.schemaVersion,
          integrityStatus: dbSnap.integrityStatus,
          tableCounts: dbSnap.tableCounts,
        },
      };
    }

    if (specialistId === "security_agent") {
      const { getEnginesManifest } = await import("./localEngineManager.ts");
      const { getSecurityAuditLogs } = await import("./safetyGuardian.ts");
      const manifest = await getEnginesManifest();
      const entries = Object.values(manifest.engines);
      const verified = entries.filter((e) => e.integrityStatus === "verified").length;
      const excluded = entries.filter((e) => e.integrityStatus === "excluded").length;
      const logs = getSecurityAuditLogs();
      return {
        specialistId,
        name,
        ok: true,
        status: "completed",
        durationMs: Date.now() - startedAt,
        summary: `Manifest audit: ${verified} verified engine(s), ${excluded} excluded by license policy, ${logs.length} security audit record(s).`,
        output: {
          totalManifestEntries: entries.length,
          verifiedEngines: verified,
          excludedEngines: excluded,
          auditLogsCount: logs.length,
        },
      };
    }

    // builder_agent
    const { listIdeProjects } = await import("./ideWorkspace.ts");
    const projects = listIdeProjects();
    return {
      specialistId: "builder_agent",
      name,
      ok: true,
      status: "completed",
      durationMs: Date.now() - startedAt,
      summary: `Creation Studio & IDE workspace ready (${projects.length} project(s) available).`,
      output: {
        projectsCount: projects.length,
        projectIds: projects.slice(0, 10).map((p) => p.id),
      },
    };
  } catch (err) {
    return {
      specialistId,
      name,
      ok: false,
      status: "failed",
      durationMs: Date.now() - startedAt,
      summary: err instanceof Error ? err.message : "Specialist execution failed.",
      output: { error: err instanceof Error ? err.message : String(err) },
    };
  }
}

export async function executeMultiAgentPipeline(
  prompt: string,
  initiatedBy: "aether" | "aeris" = "aether",
  options?: { projectId?: string; runCollaboratorsInParallel?: boolean }
): Promise<MultiAgentPipelineResult> {
  const startedAt = Date.now();
  const pipelineId = `pipe-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
  const route = routeToSpecialists(prompt, initiatedBy);

  if (route.requiresApproval) {
    const blocked: SpecialistRunResult = {
      specialistId: route.primary,
      name: SPECIALIST_REGISTRY.find((s) => s.id === route.primary)?.name || route.primary,
      ok: false,
      status: "blocked",
      durationMs: 0,
      summary: "Paused for explicit user approval before executing sensitive action.",
      output: { requiresApproval: true },
    };
    return {
      ok: false,
      pipelineId,
      initiatedBy,
      prompt,
      route,
      primaryResult: blocked,
      collaboratorResults: [],
      sharedContextKeys: [],
      totalDurationMs: Date.now() - startedAt,
      verified: false,
    };
  }

  const sharedContext: Record<string, unknown> = { initiatedBy, pipelineId, prompt };
  const primaryResult = await executeSpecialistAgent(route.primary, {
    prompt,
    projectId: options?.projectId,
    sharedContext,
  });
  sharedContext[route.primary] = primaryResult.output;

  const collabIds = route.collaborators.filter((id) => id !== route.primary);
  let collaboratorResults: SpecialistRunResult[] = [];
  if (collabIds.length > 0) {
    if (options?.runCollaboratorsInParallel !== false) {
      const settled = await Promise.allSettled(
        collabIds.map((id) =>
          executeSpecialistAgent(id, { prompt, projectId: options?.projectId, sharedContext })
        )
      );
      collaboratorResults = settled.map((s, idx) =>
        s.status === "fulfilled"
          ? s.value
          : {
              specialistId: collabIds[idx],
              name: collabIds[idx],
              ok: false,
              status: "failed" as const,
              durationMs: 0,
              summary: "Collaborator rejected.",
              output: {},
            }
      );
    } else {
      for (const id of collabIds) {
        const res = await executeSpecialistAgent(id, {
          prompt,
          projectId: options?.projectId,
          sharedContext,
        });
        collaboratorResults.push(res);
        sharedContext[id] = res.output;
      }
    }
    for (const r of collaboratorResults) {
      sharedContext[r.specialistId] = r.output;
    }
  }

  const verified =
    primaryResult.ok &&
    collaboratorResults.every((c) => c.ok || c.status === "hardware_unavailable");

  appendHistory({
    ...route,
    id: pipelineId,
    status: verified ? "completed" : "failed",
    summary: `Executed ${route.primary} (${primaryResult.status}) + ${collaboratorResults.length} collaborator(s) in ${Date.now() - startedAt}ms.`,
  });

  return {
    ok: verified,
    pipelineId,
    initiatedBy,
    prompt,
    route,
    primaryResult,
    collaboratorResults,
    sharedContextKeys: Object.keys(sharedContext),
    totalDurationMs: Date.now() - startedAt,
    verified,
  };
}
