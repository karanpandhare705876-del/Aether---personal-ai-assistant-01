import fs from "node:fs";
import path from "node:path";
import { simpleGit } from "simple-git";
import { getProjectRoot, listIdeProjects, validateProjectId } from "./ideWorkspace.ts";

export interface CodingEngineEntry {
  id: string;
  name: string;
  repository: string;
  license: string;
  language: string;
  status: "active_builtin" | "optional_external" | "license_rejected";
  estimatedSizeLabel: string;
  note: string;
  missingPrerequisites: string[];
}

export interface RepoArchitectureReport {
  ok: boolean;
  rootName: string;
  fileCount: number;
  directoryCount: number;
  totalBytes: number;
  languages: Record<string, number>;
  topDirectories: string[];
  hasPackageJson: boolean;
  packageName?: string;
  dependenciesCount: number;
  devDependenciesCount: number;
  scripts: string[];
  frameworksDetected: string[];
  testFilesCount: number;
  error?: string;
}

export interface GitStatusReport {
  ok: boolean;
  isRepo: boolean;
  branch?: string;
  modified: string[];
  created: string[];
  deleted: string[];
  untracked: string[];
  ahead?: number;
  behind?: number;
  recentCommits: Array<{ hash: string; date: string; message: string }>;
  error?: string;
}

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", ".aether-data", ".aether-engines", "build"]);

const EXT_LANG_MAP: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript (React)",
  ".js": "JavaScript",
  ".mjs": "JavaScript (ESM)",
  ".jsx": "JavaScript (React)",
  ".py": "Python",
  ".kt": "Kotlin",
  ".java": "Java",
  ".json": "JSON",
  ".md": "Markdown",
  ".css": "CSS",
  ".html": "HTML",
  ".sh": "Shell",
  ".yml": "YAML",
  ".yaml": "YAML",
  ".kts": "Kotlin Gradle",
};

export function listCodingEngineCatalog(): CodingEngineEntry[] {
  return [
    {
      id: "aether-coding-agent",
      name: "AETHER Unified Autonomous Coding Agent",
      repository: "local://server/autonomousCodingAgent.ts",
      license: "MIT (Original AETHER)",
      language: "TypeScript",
      status: "active_builtin",
      estimatedSizeLabel: "Built-in",
      note: "Active unified engine shared by AETHER & AERIS: multi-file edit, diagnostics, test/lint runner, auto-fix, snapshot rollback, and local Git integration (simple-git).",
      missingPrerequisites: [],
    },
    {
      id: "simple-git",
      name: "simple-git Local Repository Manager",
      repository: "https://github.com/steveukx/git-js",
      license: "MIT",
      language: "TypeScript",
      status: "active_builtin",
      estimatedSizeLabel: "~0.5 MB",
      note: "Directly installed local Git status, diff, branch, and commit engine.",
      missingPrerequisites: [],
    },
    {
      id: "openhands",
      name: "OpenHands",
      repository: "https://github.com/All-Hands-AI/OpenHands",
      license: "MIT",
      language: "TypeScript / Python",
      status: "optional_external",
      estimatedSizeLabel: "~758 MB repo + Docker",
      note: "Optional external sandbox coding agent; requires Docker & large host resources. Reuses AETHER Unified Coding Agent by default.",
      missingPrerequisites: ["docker", "python3-pip"],
    },
    {
      id: "swe-agent",
      name: "SWE-agent",
      repository: "https://github.com/SWE-agent/SWE-agent",
      license: "MIT",
      language: "Python",
      status: "optional_external",
      estimatedSizeLabel: "~70 MB + Python deps",
      note: "Optional Python issue-fixing research agent; requires python3-pip and model credentials.",
      missingPrerequisites: ["python3-pip"],
    },
    {
      id: "aider",
      name: "Aider",
      repository: "https://github.com/Aider-AI/aider",
      license: "Apache-2.0",
      language: "Python",
      status: "optional_external",
      estimatedSizeLabel: "~137 MB + Python deps",
      note: "Optional Python CLI pair-programmer; requires python3-pip on host.",
      missingPrerequisites: ["python3-pip"],
    },
    {
      id: "continue",
      name: "Continue",
      repository: "https://github.com/continuedev/continue",
      license: "Apache-2.0",
      language: "TypeScript",
      status: "optional_external",
      estimatedSizeLabel: "~852 MB repo",
      note: "IDE extension suite (VS Code / JetBrains); not duplicated inside web server bundle.",
      missingPrerequisites: ["VS Code / JetBrains IDE"],
    },
    {
      id: "cline",
      name: "Cline",
      repository: "https://github.com/cline/cline",
      license: "Apache-2.0",
      language: "TypeScript",
      status: "optional_external",
      estimatedSizeLabel: "~626 MB repo",
      note: "VS Code extension architecture; core autonomous plan/inspect/edit/verify loop is already built natively into AETHER.",
      missingPrerequisites: ["VS Code IDE"],
    },
    {
      id: "roo-code",
      name: "Roo Code",
      repository: "https://github.com/RooCodeInc/Roo-Code",
      license: "Apache-2.0",
      language: "TypeScript",
      status: "optional_external",
      estimatedSizeLabel: "~359 MB repo",
      note: "VS Code multi-mode coding extension; specialist mode routing is implemented natively in server/specialistAgents.ts.",
      missingPrerequisites: ["VS Code IDE"],
    },
    {
      id: "skyvern",
      name: "Skyvern",
      repository: "https://github.com/Skyvern-AI/skyvern",
      license: "AGPL-3.0",
      language: "Python",
      status: "license_rejected",
      estimatedSizeLabel: "~695 MB repo",
      note: "Excluded under AETHER permissive commercial-clean license policy (AGPL-3.0). Playwright + Vision/OCR covers browser automation cleanly.",
      missingPrerequisites: ["AGPL-3.0 license policy restriction"],
    },
  ];
}

function resolveSafeTargetRoot(projectId?: string): string {
  if (projectId && projectId.trim()) {
    const cleanId = validateProjectId(projectId.trim());
    return getProjectRoot(cleanId);
  }
  return path.resolve(process.cwd());
}

export function analyzeRepositoryArchitecture(projectId?: string): RepoArchitectureReport {
  let root: string;
  try {
    root = resolveSafeTargetRoot(projectId);
  } catch (err) {
    return {
      ok: false,
      rootName: projectId || "workspace",
      fileCount: 0,
      directoryCount: 0,
      totalBytes: 0,
      languages: {},
      topDirectories: [],
      hasPackageJson: false,
      dependenciesCount: 0,
      devDependenciesCount: 0,
      scripts: [],
      frameworksDetected: [],
      testFilesCount: 0,
      error: err instanceof Error ? err.message : "Invalid project path.",
    };
  }

  if (!fs.existsSync(root)) {
    return {
      ok: false,
      rootName: path.basename(root),
      fileCount: 0,
      directoryCount: 0,
      totalBytes: 0,
      languages: {},
      topDirectories: [],
      hasPackageJson: false,
      dependenciesCount: 0,
      devDependenciesCount: 0,
      scripts: [],
      frameworksDetected: [],
      testFilesCount: 0,
      error: "Target directory does not exist.",
    };
  }

  let fileCount = 0;
  let directoryCount = 0;
  let totalBytes = 0;
  let testFilesCount = 0;
  const languages: Record<string, number> = {};
  const topDirectories: string[] = [];

  const topEntries = fs.readdirSync(root, { withFileTypes: true });
  for (const e of topEntries) {
    if (e.isDirectory() && !SKIP_DIRS.has(e.name)) {
      topDirectories.push(e.name);
    }
  }

  const stack: string[] = [root];
  let visited = 0;
  while (stack.length > 0 && visited < 4000) {
    const current = stack.pop()!;
    visited += 1;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        directoryCount += 1;
        stack.push(full);
      } else if (entry.isFile()) {
        fileCount += 1;
        try {
          totalBytes += fs.statSync(full).size;
        } catch {
          // ignore
        }
        const ext = path.extname(entry.name).toLowerCase();
        const lang = EXT_LANG_MAP[ext];
        if (lang) languages[lang] = (languages[lang] || 0) + 1;
        if (/\.(test|spec)\.(ts|tsx|js|mjs|py)$/i.test(entry.name)) {
          testFilesCount += 1;
        }
      }
    }
  }

  let hasPackageJson = false;
  let packageName: string | undefined;
  let dependenciesCount = 0;
  let devDependenciesCount = 0;
  let scripts: string[] = [];
  const frameworksDetected: string[] = [];

  const pkgPath = path.join(root, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      hasPackageJson = true;
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
        name?: string;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        scripts?: Record<string, string>;
      };
      packageName = pkg.name;
      const deps = pkg.dependencies || {};
      const devDeps = pkg.devDependencies || {};
      dependenciesCount = Object.keys(deps).length;
      devDependenciesCount = Object.keys(devDeps).length;
      scripts = Object.keys(pkg.scripts || {});
      const allDeps = { ...deps, ...devDeps };
      if (allDeps.react) frameworksDetected.push("React");
      if (allDeps.vite) frameworksDetected.push("Vite");
      if (allDeps.express) frameworksDetected.push("Express");
      if (allDeps.tailwindcss) frameworksDetected.push("Tailwind CSS");
      if (allDeps.playwright) frameworksDetected.push("Playwright");
      if (allDeps["node-red"]) frameworksDetected.push("Node-RED");
      if (allDeps.three) frameworksDetected.push("Three.js");
      if (allDeps.firebase) frameworksDetected.push("Firebase");
    } catch {
      // ignore malformed package.json
    }
  }

  if (fs.existsSync(path.join(root, "android-companion"))) {
    frameworksDetected.push("Android Kotlin (Companion)");
  }

  return {
    ok: true,
    rootName: path.basename(root),
    fileCount,
    directoryCount,
    totalBytes,
    languages,
    topDirectories: topDirectories.sort().slice(0, 20),
    hasPackageJson,
    packageName,
    dependenciesCount,
    devDependenciesCount,
    scripts,
    frameworksDetected,
    testFilesCount,
  };
}

export async function getGitRepositoryStatus(projectId?: string): Promise<GitStatusReport> {
  try {
    const root = resolveSafeTargetRoot(projectId);
    const git = simpleGit({ baseDir: root });
    const isRepo = await git.checkIsRepo();
    if (!isRepo) {
      return {
        ok: true,
        isRepo: false,
        modified: [],
        created: [],
        deleted: [],
        untracked: [],
        recentCommits: [],
      };
    }
    const status = await git.status();
    const log = await git.log({ maxCount: 8 }).catch(() => ({ all: [] as any[] }));
    return {
      ok: true,
      isRepo: true,
      branch: status.current || "HEAD",
      modified: status.modified.slice(0, 40),
      created: status.created.slice(0, 40),
      deleted: status.deleted.slice(0, 40),
      untracked: status.not_added.slice(0, 40),
      ahead: status.ahead,
      behind: status.behind,
      recentCommits: (log.all || []).map((c: any) => ({
        hash: String(c.hash || "").slice(0, 8),
        date: String(c.date || ""),
        message: String(c.message || "").slice(0, 120),
      })),
    };
  } catch (err) {
    return {
      ok: false,
      isRepo: false,
      modified: [],
      created: [],
      deleted: [],
      untracked: [],
      recentCommits: [],
      error: err instanceof Error ? err.message : "Git status check failed.",
    };
  }
}

export async function getGitRepositoryDiff(projectId?: string): Promise<{ ok: boolean; diff: string; error?: string }> {
  try {
    const root = resolveSafeTargetRoot(projectId);
    const git = simpleGit({ baseDir: root });
    const isRepo = await git.checkIsRepo();
    if (!isRepo) return { ok: true, diff: "" };
    const diff = await git.diff(["--stat"]);
    return { ok: true, diff: diff.slice(0, 8000) };
  } catch (err) {
    return {
      ok: false,
      diff: "",
      error: err instanceof Error ? err.message : "Git diff failed.",
    };
  }
}

export function getIdeProjectsSummary() {
  try {
    return listIdeProjects();
  } catch {
    return [];
  }
}
