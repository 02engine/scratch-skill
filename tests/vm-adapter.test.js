import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initProject, buildProject } from "../src/commands/core.js";
import { loadProject } from "../src/config/load.js";
import { createOptionalVm } from "../src/runtime/vm-adapter.js";

test("optional scratch-vm adapter can load and green-flag a candidate", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-vm-adapter-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "VM" });
  const built = await buildProject(await loadProject(root));
  const adapter = await createOptionalVm();
  await adapter.load(built.file);
  assert.equal(adapter.targets().length, 1);
  adapter.greenFlag();
  adapter.stop();
});
