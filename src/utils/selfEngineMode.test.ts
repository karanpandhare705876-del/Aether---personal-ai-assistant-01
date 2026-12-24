import test from "node:test";
import assert from "node:assert/strict";
import {
  detectExplicitApiRequest,
  detectExplicitLocalRequest,
  resolve3dProviderForPrompt,
  resolveImageProviderForPrompt,
  shouldUseCloudApi,
} from "./selfEngineMode.ts";

test("selfEngineMode defaults to local-first and only uses API on explicit request", () => {
  // Plain prompts stay 100% local by default
  assert.equal(detectExplicitApiRequest("Create a neon cyber dragon"), false);
  assert.equal(resolveImageProviderForPrompt("Create a neon cyber dragon", { mode: "local-first" }), "procedural-image");
  assert.equal(resolve3dProviderForPrompt("3D eagle hologram", { mode: "local-first" }), "procedural-3d");
  assert.equal(shouldUseCloudApi("voice", { mode: "local-first" }), false);

  // Explicit English / Hinglish API opt-in triggers cloud API with fallback
  assert.equal(detectExplicitApiRequest("Create a realistic tiger api se"), true);
  assert.equal(detectExplicitApiRequest("Generate city skyline using cloud api"), true);
  assert.equal(detectExplicitApiRequest("Make a dragon gemini se"), true);
  assert.equal(
    resolveImageProviderForPrompt("Create a realistic tiger api se", { mode: "local-first" }),
    "auto"
  );
  assert.equal(
    resolve3dProviderForPrompt("3D sports car use api", { mode: "local-first", selectedProvider: "local" }),
    "auto"
  );
  assert.equal(
    shouldUseCloudApi("voice", { mode: "local-first", explicitApi: true }),
    true
  );

  // Explicit local / bina api overrides even in api-preferred mode
  assert.equal(detectExplicitLocalRequest("Create wallpaper bina api"), true);
  assert.equal(
    resolveImageProviderForPrompt("Create wallpaper bina api", { mode: "api-preferred" }),
    "procedural-image"
  );
  assert.equal(
    resolve3dProviderForPrompt("3D planet khud se", { mode: "api-preferred" }),
    "procedural-3d"
  );

  // Strict local-only blocks cloud API even when explicitly requested
  assert.equal(
    resolveImageProviderForPrompt("Tiger api se", { mode: "local-only", explicitApi: true }),
    "procedural-image"
  );
  assert.equal(
    resolve3dProviderForPrompt("Car use api", { mode: "local-only", explicitApi: true }),
    "procedural-3d"
  );
  assert.equal(
    shouldUseCloudApi("voice", { mode: "local-only", explicitApi: true }),
    false
  );
});
