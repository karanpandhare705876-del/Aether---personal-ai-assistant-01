import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const RULES_PATH = path.resolve(process.cwd(), "firestore.rules");
const BLUEPRINT_PATH = path.resolve(process.cwd(), "firebase-blueprint.json");

test("firestore.rules enforces fail-closed default deny, ownership checks, and field allowlists", () => {
  assert.ok(fs.existsSync(RULES_PATH), "firestore.rules must exist at repository root.");
  const rules = fs.readFileSync(RULES_PATH, "utf8");

  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /function isSignedIn\(\)/);
  assert.match(rules, /function isOwner\(userId\)/);
  assert.match(rules, /request\.auth\.uid == userId/);
  assert.match(rules, /hasOnly\(/);
  assert.match(rules, /hasAll\(/);
  assert.match(rules, /match \/users\/\{userId\}/);
  assert.match(rules, /match \/knowledgeEntries\/\{entryId\}/);
  assert.match(rules, /match \/brainMemories\/\{memoryId\}/);
  assert.doesNotMatch(rules, /allow read, write:\s*if true/);
});

test("firebase-blueprint.json defines entities and firestore paths cleanly", () => {
  assert.ok(fs.existsSync(BLUEPRINT_PATH), "firebase-blueprint.json must exist at repository root.");
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, "utf8")) as {
    entities?: Record<string, unknown>;
    firestore?: Record<string, unknown>;
  };
  assert.ok(blueprint.entities?.UserWorkspaceProfile);
  assert.ok(blueprint.entities?.ChatConversationDoc);
  assert.ok(blueprint.entities?.KnowledgeEntryDoc);
  assert.ok(blueprint.entities?.BrainMemoryDoc);
  assert.ok(blueprint.firestore?.["/users/{userId}"]);
  assert.ok(blueprint.firestore?.["/users/{userId}/knowledgeEntries/{entryId}"]);
});
