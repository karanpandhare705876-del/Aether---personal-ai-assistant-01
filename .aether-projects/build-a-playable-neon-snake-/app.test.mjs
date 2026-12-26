import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("snake scaffold includes board, touch pad, and best score storage", () => {
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const js = fs.readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.ok(html.includes("<canvas") && html.includes("data-dir="));
  assert.ok(js.includes("aether_snake_best") && js.includes("spawnFood"));
});
