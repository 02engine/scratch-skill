import fs from "node:fs/promises";
import path from "node:path";
import { hashFiles, pathExists, readJson, sha256, walkFiles, writeJson } from "../project/util.js";
import { projectHash } from "../project/canonical.js";

export const statePaths = paths => ({
  state: path.join(paths.sync, "state.json"),
  base: path.join(paths.sync, "base.ir.json"),
  conflicts: path.join(paths.sync, "conflicts"),
  backups: path.join(paths.sync, "backups"),
  resolutions: path.join(paths.sync, "resolutions.json")
});

export const sourceHash = async ({ root, configFile, paths }) => {
  const files = [configFile];
  for (const directory of [paths.source, paths.assets, paths.extensions]) files.push(...await walkFiles(directory));
  return hashFiles(root, [...new Set(files)]);
};

export const fileHash = async file => await pathExists(file) ? sha256(await fs.readFile(file)) : null;

export const readSyncState = async paths => {
  const files = statePaths(paths);
  return await pathExists(files.state) ? readJson(files.state) : null;
};

export const readBaseProject = async paths => {
  const file = statePaths(paths).base;
  return await pathExists(file) ? readJson(file) : null;
};

export const saveBaseline = async ({ root, config, configFile, paths, project, direction }) => {
  const files = statePaths(paths);
  await fs.mkdir(paths.sync, { recursive: true });
  await writeJson(files.base, project);
  const state = {
    protocol: "scratch-sync/v1",
    projectId: config.projectId,
    baseIrHash: projectHash(project),
    sourceHash: await sourceHash({ root, configFile, paths }),
    inputSb3Hash: await fileHash(paths.inputSb3),
    outputSb3Hash: await fileHash(paths.outputSb3),
    lastDirection: direction,
    syncedAt: new Date().toISOString()
  };
  await writeJson(files.state, state);
  return state;
};

export const getStatus = async project => {
  const { root, config, configFile, paths } = project;
  const previous = await readSyncState(paths);
  const currentSourceHash = await sourceHash({ root, configFile, paths }).catch(() => null);
  const currentInputHash = await fileHash(paths.inputSb3);
  const conflicts = await walkFiles(statePaths(paths).conflicts, file => file.endsWith(".json"));
  const sourceChanged = previous ? previous.sourceHash !== currentSourceHash : null;
  const sb3Changed = previous ? previous.inputSb3Hash !== currentInputHash : null;
  let state = "uninitialized";
  let recommendedAction = "import-or-export";
  if (conflicts.length) { state = "conflicted"; recommendedAction = "resolve"; }
  else if (previous) {
    if (sourceChanged && sb3Changed) { state = "both-changed"; recommendedAction = "merge"; }
    else if (sourceChanged) { state = "source-only"; recommendedAction = "build"; }
    else if (sb3Changed) { state = currentInputHash ? "sb3-only" : "missing-input"; recommendedAction = currentInputHash ? "pull" : "restore-input-or-continue"; }
    else { state = "clean"; recommendedAction = "none"; }
  }
  return {
    project: config.name,
    projectId: config.projectId,
    state,
    sourceState: sourceChanged === null ? "uninitialized" : sourceChanged ? "changed" : "unchanged",
    sb3State: sb3Changed === null ? "uninitialized" : sb3Changed ? "changed" : "unchanged",
    baseAvailable: await pathExists(statePaths(paths).base),
    conflicts: conflicts.length,
    recommendedAction,
    inputSb3: path.relative(root, paths.inputSb3).replaceAll("\\", "/"),
    outputSb3: path.relative(root, paths.outputSb3).replaceAll("\\", "/")
  };
};
