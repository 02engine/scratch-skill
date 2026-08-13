import test from "node:test";
import assert from "node:assert/strict";
import { mergeProjects } from "../src/sync/merge.js";

test("three-way merge combines non-overlapping changes", () => {
  const base = { targets: [{ name: "Stage", volume: 100 }], meta: { vm: "base" } };
  const source = { targets: [{ name: "Stage", volume: 80 }], meta: { vm: "base" } };
  const external = { targets: [{ name: "Stage", volume: 100 }], meta: { vm: "external" } };
  const result = mergeProjects(base, source, external);
  assert.equal(result.clean, true);
  assert.equal(result.project.targets[0].volume, 80);
  assert.equal(result.project.meta.vm, "external");
});

test("three-way merge reports same-field conflicts", () => {
  const base = { value: 1 };
  const result = mergeProjects(base, { value: 2 }, { value: 3 });
  assert.equal(result.clean, false);
  assert.equal(result.conflicts[0].path, "/value");
  const resolved = mergeProjects(base, { value: 2 }, { value: 3 }, { "/value": { take: "external" } });
  assert.equal(resolved.clean, true);
  assert.equal(resolved.project.value, 3);
});
