import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildProject, initProject } from "../src/commands/core.js";
import { loadProject } from "../src/config/load.js";
import { runRuntimeTests } from "../src/runtime/test-runner.js";

test("runtime JSON protocol executes green flag and assertions", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-runtime-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "Runtime Test" });
  const loaded = await loadProject(root);
  const built = await buildProject(loaded);
  await fs.mkdir(loaded.paths.tests, { recursive: true });
  const file = path.join(loaded.paths.tests, "smoke.scratch-test.json");
  await fs.writeFile(file, JSON.stringify({ format: "scratch-runtime-test/v1", name: "green flag smoke", steps: [{ action: "greenFlag" }, { action: "wait", ms: 10 }, { assert: { runtimeErrors: true, equals: 0 } }, { action: "stop" }] }));
  const result = await runRuntimeTests({ sb3: built.file, testsDirectory: loaded.paths.tests });
  assert.equal(result.pass, true);
  assert.equal(result.tests.length, 1);
});
