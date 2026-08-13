import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildProject, getStatus, initProject, mergeProject, pullProject } from "../src/commands/core.js";
import { loadProject } from "../src/config/load.js";

test("pull imports an external-only SB3 change", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-pull-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "Pull" });
  const loaded = await loadProject(root);
  const built = await buildProject(loaded);
  await fs.mkdir(path.dirname(loaded.paths.inputSb3), { recursive: true });
  await fs.copyFile(built.file, loaded.paths.inputSb3);
  const status = await getStatus(loaded);
  assert.equal(status.state, "sb3-only");
  const pulled = await pullProject(loaded);
  assert.equal(pulled.targets, 1);
  assert.equal((await getStatus(loaded)).state, "clean");
});

test("merge writes structured conflicts without replacing source", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-merge-flow-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "Merge" });
  const loaded = await loadProject(root);
  const targetFile = path.join(loaded.paths.source, "stage", "target.json");
  const target = JSON.parse(await fs.readFile(targetFile, "utf8"));
  target.volume = 90;
  await fs.writeFile(targetFile, `${JSON.stringify(target, null, 2)}\n`);
  const built = await buildProject(loaded);
  const archive = await import("../src/sb3/archive.js");
  const external = await archive.readSb3(built.file);
  external.project.targets[0].volume = 70;
  await archive.writeSb3(loaded.paths.inputSb3, external.project, new Map(await Promise.all(Object.values(external.zip.files).filter(entry => entry.name !== "project.json" && !entry.dir).map(async entry => [entry.name, await entry.async("nodebuffer")]))));
  assert.equal((await getStatus(loaded)).state, "both-changed");
  const result = await mergeProject(loaded);
  assert.equal(result.merged, false);
  assert.ok(result.conflicts > 0);
  const unchanged = JSON.parse(await fs.readFile(targetFile, "utf8"));
  assert.equal(unchanged.volume, 90);
});
