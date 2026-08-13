import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initProject, buildProject } from "../src/commands/core.js";
import { loadProject } from "../src/config/load.js";
import { createHarnessServer } from "../src/runtime/harness.js";

test("bundled harness serves a candidate without external repositories", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-harness-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "Harness" });
  const built = await buildProject(await loadProject(root));
  const harness = await createHarnessServer({ sb3: built.file });
  t.after(() => harness.close());
  const response = await fetch(`${harness.url}api/project`);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.project.summary.valid, true);
  assert.equal(payload.project.targets.length, 1);
});
