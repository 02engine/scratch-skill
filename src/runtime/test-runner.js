import fs from "node:fs/promises";
import path from "node:path";
import { createOptionalVm } from "./vm-adapter.js";
import { ScratchSkillError } from "../project/errors.js";
import { walkFiles } from "../project/util.js";

const valueAt = (adapter, ref) => {
  if (ref.variable) return adapter.variable(ref.variable[0], ref.variable[1]);
  if (ref.list) return adapter.list(ref.list[0], ref.list[1]);
  if (ref.clones) return adapter.clones(ref.clones);
  if (ref.runtimeErrors) return adapter.errors().length;
  if (ref.threads) return adapter.threads();
  throw new ScratchSkillError("TEST_REFERENCE_INVALID", "Assertion must reference variable, list, clones, threads, or runtimeErrors.", { ref });
};

const compare = (actual, assertion) => {
  if (Object.hasOwn(assertion, "equals")) return { pass: JSON.stringify(actual) === JSON.stringify(assertion.equals), expected: assertion.equals };
  if (Object.hasOwn(assertion, "notEquals")) return { pass: JSON.stringify(actual) !== JSON.stringify(assertion.notEquals), expected: { notEquals: assertion.notEquals } };
  if (Object.hasOwn(assertion, "greaterThan")) return { pass: Number(actual) > Number(assertion.greaterThan), expected: { greaterThan: assertion.greaterThan } };
  if (Object.hasOwn(assertion, "contains")) return { pass: Array.isArray(actual) ? actual.includes(assertion.contains) : String(actual).includes(String(assertion.contains)), expected: { contains: assertion.contains } };
  throw new ScratchSkillError("TEST_COMPARATOR_INVALID", "Assertion requires equals, notEquals, greaterThan, or contains.");
};

const runOne = async (adapter, test) => {
  const steps = [];
  for (const [index, step] of (test.steps || []).entries()) {
    const started = performance.now();
    if (step.action === "greenFlag") adapter.greenFlag();
    else if (step.action === "stop") adapter.stop();
    else if (step.action === "broadcast") adapter.broadcast(step.name);
    else if (step.action === "wait") await adapter.wait(Number(step.ms) || 0);
    else if (step.assert) {
      const actual = valueAt(adapter, step.assert);
      const result = compare(actual, step.assert);
      steps.push({ index, action: "assert", actual, ...result, durationMs: Math.round(performance.now() - started) });
      if (!result.pass) return { name: test.name, pass: false, steps, failedAt: index };
      continue;
    } else throw new ScratchSkillError("TEST_ACTION_INVALID", `Unsupported test action at step ${index}.`, { step });
    steps.push({ index, action: step.action, pass: true, durationMs: Math.round(performance.now() - started) });
  }
  return { name: test.name, pass: true, steps };
};

export const runRuntimeTests = async ({ sb3, testsDirectory, file }) => {
  const files = file ? [path.resolve(file)] : await walkFiles(testsDirectory, candidate => candidate.endsWith(".scratch-test.json"));
  if (!files.length) return { pass: true, tests: [], message: "No .scratch-test.json files found." };
  const results = [];
  for (const testFile of files) {
    const definition = JSON.parse(await fs.readFile(testFile, "utf8"));
    if (definition.format !== "scratch-runtime-test/v1") throw new ScratchSkillError("TEST_FORMAT_INVALID", `Unsupported test format in ${testFile}.`);
    const adapter = await createOptionalVm();
    await adapter.load(sb3);
    const result = await runOne(adapter, definition);
    adapter.stop();
    results.push({ file: testFile, ...result, runtimeErrors: adapter.errors() });
  }
  return { pass: results.every(result => result.pass && result.runtimeErrors.length === 0), tests: results };
};
