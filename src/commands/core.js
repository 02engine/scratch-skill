import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CONFIG_FILE, defaultConfig } from "../config/defaults.js";
import { loadProject, resolveProjectPaths } from "../config/load.js";
import { diffProjects, projectHash } from "../project/canonical.js";
import { projectJsonToSource, sourceToProjectJson } from "../project/format.js";
import { createPlaceholderCostume, createStarterArchive } from "../project/starter.js";
import { ScratchSkillError } from "../project/errors.js";
import { atomicWrite, copyDirectory, pathExists, readJson, removeInside, slugify, stableId, writeJson } from "../project/util.js";
import { readSb3, writeSb3 } from "../sb3/archive.js";
import { getStatus, readBaseProject, saveBaseline, statePaths } from "../sync/state.js";
import { mergeProjects } from "../sync/merge.js";
import { describeBlock, searchBlocks, setProjectExtensionInfos } from "../vendor/catalog.js";
import { validateProjectJson, validateSourceAssets, validateZipAssets } from "../validation/project.js";
import {
  addExtension, extensionBlocks as getExtensionBlocks, extensionDocs as getExtensionDocs, extensionSources as getExtensionSources,
  inspectExtension, listExtensions, registerExtension, removeExtension, searchExtensions
} from "../extensions/registry.js";
import { createOptionalVm } from "../runtime/vm-adapter.js";
import { createExternalRunSession } from "../runtime/external-runner.js";
import { runRuntimeTests } from "../runtime/test-runner.js";

const assertValid = (project, zip, profiles = [], root = null) => {
  const result = validateProjectJson(project, { profiles });
  if (zip) result.errors.push(...validateZipAssets(project, zip));
  result.valid = result.errors.length === 0;
  if (!result.valid) throw new ScratchSkillError("VALIDATION_FAILED", "Scratch project validation failed.", result);
  return result;
};

const assertSourceAssets = async (loaded, project) => {
  const errors = await validateSourceAssets(project, loaded.root);
  if (errors.length) throw new ScratchSkillError("SOURCE_ASSET_VALIDATION_FAILED", "Source asset validation failed.", { errors });
};

const configForRoot = (root, name) => {
  const id = slugify(name, "scratch-project");
  return defaultConfig(name, id);
};

const initializeRoot = async (root, name) => {
  if (await pathExists(path.join(root, CONFIG_FILE))) throw new ScratchSkillError("PROJECT_EXISTS", `${CONFIG_FILE} already exists.`, { root });
  await fs.mkdir(root, { recursive: true });
  const config = configForRoot(root, name);
  await writeJson(path.join(root, CONFIG_FILE), config);
  return loadProject(root);
};

export const initProject = async ({ directory, name }) => {
  const root = path.resolve(directory || process.cwd());
  const project = await initializeRoot(root, name || path.basename(root));
  const starter = createStarterArchive(project.config.name);
  const targets = await projectJsonToSource({ ...project, ...starter });
  const built = await sourceToProjectJson(project);
  await writeSb3(project.paths.candidate, built.project, built.assetFiles);
  await saveBaseline({ ...project, project: built.project, direction: "init" });
  return { root, config: project.configFile, targets, candidate: project.paths.candidate };
};

export const importProject = async ({ sb3, directory, name }) => {
  const input = path.resolve(sb3);
  const archive = await readSb3(input);
  assertValid(archive.project, archive.zip);
  const root = path.resolve(directory || path.join(path.dirname(input), slugify(path.basename(input, path.extname(input)))));
  const project = await initializeRoot(root, name || path.basename(input, path.extname(input)));
  await fs.mkdir(path.dirname(project.paths.inputSb3), { recursive: true });
  await atomicWrite(project.paths.inputSb3, archive.bytes);
  const targets = await projectJsonToSource({ ...project, project: archive.project, zip: archive.zip });
  const rebuilt = await sourceToProjectJson(project);
  const semantic = diffProjects(archive.project, rebuilt.project, { semantic: true });
  if (!semantic.equal) {
    await writeJson(path.join(project.paths.sync, "import-roundtrip-report.json"), { format: "scratch-import-report/v1", equal: semantic.equal, differences: semantic.count, categories: semantic.categories, sample: semantic.changes.slice(0, 200) });
    throw new ScratchSkillError("IMPORT_ROUNDTRIP_FAILED", "Imported SB3 could not be reconstructed without semantic differences.", { differences: semantic.count, categories: semantic.categories, sample: semantic.changes.slice(0, 20), root });
  }
  await saveBaseline({ ...project, project: archive.project, direction: "import" });
  return { root, config: project.configFile, targets, semanticRoundtrip: { equal: semantic.equal, differences: semantic.count, sample: semantic.changes.slice(0, 20) } };
};

export const buildProject = async (loaded, { output } = {}) => {
  const compiled = await sourceToProjectJson(loaded);
  await assertSourceAssets(loaded, compiled.project);
  const sourceValidation = assertValid(compiled.project, null, loaded.config.compatibility?.profiles, loaded.root);
  const candidate = output ? path.resolve(loaded.root, output) : loaded.paths.candidate;
  const written = await writeSb3(candidate, compiled.project, compiled.assetFiles);
  const archive = await readSb3(candidate);
  const archiveValidation = assertValid(archive.project, archive.zip, loaded.config.compatibility?.profiles);
  return { ...written, project: compiled.project, validation: { errors: 0, warnings: [...sourceValidation.warnings, ...archiveValidation.warnings] } };
};

export const validateProject = async (loaded, { sb3 } = {}) => {
  if (sb3) {
    const archive = await readSb3(path.resolve(sb3));
    return assertValid(archive.project, archive.zip, loaded?.config.compatibility?.profiles || []);
  }
  const compiled = await sourceToProjectJson(loaded);
  return assertValid(compiled.project, null, loaded.config.compatibility?.profiles);
};

export const exportProject = async loaded => {
  const status = await getStatus(loaded);
  if (status.state === "conflicted" || status.state === "both-changed") throw new ScratchSkillError("EXPORT_BLOCKED", `Export is blocked while project state is ${status.state}.`, status);
  const built = await buildProject(loaded);
  await atomicWrite(loaded.paths.outputSb3, await fs.readFile(built.file));
  const state = await saveBaseline({ ...loaded, project: built.project, direction: "export" });
  return { file: loaded.paths.outputSb3, bytes: built.bytes, state };
};

export const inspectProject = async loaded => {
  const compiled = await sourceToProjectJson(loaded);
  return {
    name: loaded.config.name,
    projectId: loaded.config.projectId,
    targets: compiled.project.targets.map(target => ({ name: target.name, isStage: target.isStage, blocks: Object.keys(target.blocks || {}).length, scripts: Object.values(target.blocks || {}).filter(block => !Array.isArray(block) && block.topLevel).length, variables: Object.keys(target.variables || {}).length, lists: Object.keys(target.lists || {}).length, costumes: target.costumes?.length || 0, sounds: target.sounds?.length || 0 })),
    extensions: compiled.project.extensions || [],
    projectHash: projectHash(compiled.project)
  };
};

export const listTargets = async loaded => {
  const project = (await sourceToProjectJson(loaded)).project;
  return project.targets.map((target, index) => ({ index, id: target.id || null, name: target.name, isStage: target.isStage === true, blocks: Object.keys(target.blocks || {}).length, assets: (target.costumes?.length || 0) + (target.sounds?.length || 0) }));
};

export const listAssets = async loaded => {
  const project = (await sourceToProjectJson(loaded)).project;
  return project.targets.flatMap(target => [
    ...(target.costumes || []).map((asset, index) => ({ target: target.name, kind: "costume", index, ...asset })),
    ...(target.sounds || []).map((asset, index) => ({ target: target.name, kind: "sound", index, ...asset }))
  ]);
};

export const addTarget = async (loaded, { name, stage = false } = {}) => {
  if (!name) throw new ScratchSkillError("ARGUMENT_REQUIRED", "target add requires --name.");
  const sourceRoot = stage ? path.join(loaded.paths.source, loaded.config.targets?.stage || "stage") : path.join(loaded.paths.source, loaded.config.targets?.spritesRoot || "sprites", slugify(name));
  if (await pathExists(path.join(sourceRoot, "target.json"))) throw new ScratchSkillError("TARGET_EXISTS", `Target ${name} already exists.`);
  if (stage && await pathExists(path.join(loaded.paths.source, loaded.config.targets?.stage || "stage", "target.json"))) throw new ScratchSkillError("STAGE_EXISTS", "A stage already exists.");
  const costume = createPlaceholderCostume("costume1");
  const relativeAsset = path.join(loaded.paths.assets, "costumes", stage ? "stage" : slugify(name), costume.md5ext);
  await fs.mkdir(path.dirname(relativeAsset), { recursive: true });
  await fs.writeFile(relativeAsset, costume.bytes);
  await fs.mkdir(path.join(sourceRoot, "scripts"), { recursive: true });
  const target = {
    format: "scratch-target/v1", id: stableId(loaded.config.projectId, "target", name), name, isStage: stage,
    currentCostume: 0, volume: 100, layerOrder: stage ? 0 : 1, visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: "all around",
    costumes: [{ id: stableId(name, "costume", costume.assetId), assetId: costume.assetId, md5ext: costume.md5ext, dataFormat: costume.dataFormat, name: costume.name, rotationCenterX: costume.rotationCenterX, rotationCenterY: costume.rotationCenterY, file: path.relative(loaded.root, relativeAsset).replaceAll("\\", "/") }], sounds: [], raw: {}
  };
  await writeJson(path.join(sourceRoot, "target.json"), target);
  await writeJson(path.join(sourceRoot, "data.json"), { variables: [], lists: [], broadcasts: [] });
  await writeJson(path.join(sourceRoot, "workspace.json"), { detachedComments: {} });
  return { name, stage, directory: path.relative(loaded.root, sourceRoot).replaceAll("\\", "/") };
};

export const removeTarget = async (loaded, name) => {
  if (!name) throw new ScratchSkillError("ARGUMENT_REQUIRED", "target remove requires a target name.");
  const project = (await sourceToProjectJson(loaded)).project;
  const target = project.targets.find(item => item.name === name);
  if (!target) throw new ScratchSkillError("TARGET_NOT_FOUND", `Target ${name} was not found.`);
  if (target.isStage) throw new ScratchSkillError("REFUSE_REMOVE_STAGE", "The stage cannot be removed.");
  const directory = path.join(loaded.paths.source, loaded.config.targets?.spritesRoot || "sprites", slugify(name));
  await removeInside(loaded.root, directory);
  return { removed: name, directory: path.relative(loaded.root, directory).replaceAll("\\", "/") };
};

export const diagnosticsProject = async loaded => {
  const status = await getStatus(loaded);
  const inspection = await inspectProject(loaded);
  const validation = await validateProject(loaded);
  return { status, inspection, validation, healthy: validation.valid && status.state !== "conflicted" && status.state !== "both-changed" };
};

export const performanceProject = async loaded => {
  const started = performance.now();
  const inspection = await inspectProject(loaded);
  const build = await buildProject(loaded);
  return { inspectMs: Math.round(performance.now() - started), buildMs: Math.round(performance.now() - started), bytes: build.bytes, targets: inspection.targets.length, blocks: inspection.targets.reduce((sum, target) => sum + target.blocks, 0), assets: inspection.targets.reduce((sum, target) => sum + target.costumes + target.sounds, 0) };
};

export const runProject = async (loaded, { waitMs = 250, adapter = "02engine", editorUrl, open = false, host = "127.0.0.1", port = 0 } = {}) => {
  const built = await buildProject(loaded);
  if (!["builtin", "vm", "scratch-vm"].includes(adapter)) {
    const configuredEditorUrl = loaded.config.runtime?.editorUrl;
    const editor = editorUrl || (adapter === "gandi" && configuredEditorUrl === "http://127.0.0.1:8601/" ? undefined : configuredEditorUrl);
    return createExternalRunSession({
      sb3: built.file,
      adapter,
      editorUrl: editor,
      open,
      host,
      port
    });
  }
  const vmAdapter = await createOptionalVm();
  await vmAdapter.load(built.file);
  vmAdapter.greenFlag();
  await vmAdapter.wait(Number(waitMs) || 250);
  const result = { targets: vmAdapter.targets(), clones: vmAdapter.targets().filter(target => target.isClone).length, threads: vmAdapter.threads(), runtimeErrors: vmAdapter.errors() };
  vmAdapter.stop();
  return { ...result, pass: result.runtimeErrors.length === 0 };
};

export const testProject = async (loaded, { file } = {}) => {
  const built = await buildProject(loaded);
  return runRuntimeTests({ sb3: built.file, testsDirectory: loaded.paths.tests, file });
};

export const roundtripProject = async loaded => {
  const built = await buildProject(loaded);
  const archive = await readSb3(built.file);
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-skill-roundtrip-"));
  try {
    const config = structuredClone(loaded.config);
    config.paths.source = "src";
    config.paths.assets = "assets";
    config.paths.extensions = "extensions";
    config.paths.tests = "tests";
    config.paths.build = "build";
    config.paths.sync = "sync";
    config.paths.inputSb3 = "input.sb3";
    config.paths.outputSb3 = "output.sb3";
    config.build.candidate = "build/candidate.sb3";
    const paths = resolveProjectPaths(tempRoot, config);
    await projectJsonToSource({ project: archive.project, zip: archive.zip, root: tempRoot, paths });
    const rebuilt = await sourceToProjectJson({ root: tempRoot, config, paths });
    const exact = diffProjects(archive.project, rebuilt.project);
    const semantic = diffProjects(archive.project, rebuilt.project, { semantic: true });
    return { exact: { equal: exact.equal, differences: exact.count, categories: exact.categories, sample: exact.changes.slice(0, 20) }, semantic: { equal: semantic.equal, differences: semantic.count, categories: semantic.categories, sample: semantic.changes.slice(0, 20) } };
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
};

export const cleanProject = async loaded => {
  await removeInside(loaded.root, loaded.paths.build);
  return { removed: path.relative(loaded.root, loaded.paths.build).replaceAll("\\", "/") };
};

export const diffProject = async loaded => {
  const source = (await sourceToProjectJson(loaded)).project;
  if (!await pathExists(loaded.paths.inputSb3)) return { source: { hash: projectHash(source) }, external: null, equal: null, changes: [] };
  const external = (await readSb3(loaded.paths.inputSb3)).project;
  const diff = diffProjects(source, external, { semantic: true });
  return { source: { hash: projectHash(source) }, external: { hash: projectHash(external) }, equal: diff.equal, changes: diff.changes.slice(0, 200), count: diff.count, categories: diff.categories };
};

const snapshotProject = async (loaded, reason) => {
  const stamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
  const destination = path.join(statePaths(loaded.paths).backups, `${stamp}-${reason}`);
  await fs.mkdir(destination, { recursive: true });
  for (const [name, source] of [["source", loaded.paths.source], ["assets", loaded.paths.assets], ["input.sb3", loaded.paths.inputSb3]]) {
    if (!await pathExists(source)) continue;
    const stat = await fs.stat(source);
    if (stat.isDirectory()) await copyDirectory(source, path.join(destination, name));
    else await fs.copyFile(source, path.join(destination, name));
  }
  return destination;
};

const replaceSourceFromArchive = async (loaded, archive) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-skill-pull-"));
  try {
    const paths = resolveProjectPaths(temp, { ...loaded.config, paths: { ...loaded.config.paths, source: "src", assets: "assets", extensions: "extensions", tests: "tests", build: "build", sync: "sync", inputSb3: "input.sb3", outputSb3: "output.sb3" }, build: { ...loaded.config.build, candidate: "build/candidate.sb3" } });
    await projectJsonToSource({ project: archive.project, zip: archive.zip, root: temp, paths });
    await removeInside(loaded.root, loaded.paths.source);
    await removeInside(loaded.root, loaded.paths.assets);
    await copyDirectory(paths.source, loaded.paths.source);
    await copyDirectory(paths.assets, loaded.paths.assets);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
};

export const pullProject = async loaded => {
  const status = await getStatus(loaded);
  if (status.state === "both-changed") throw new ScratchSkillError("PULL_REQUIRES_MERGE", "Source and input SB3 both changed; run merge instead.", status);
  if (!["sb3-only", "clean"].includes(status.state)) throw new ScratchSkillError("PULL_STATE_INVALID", `Cannot pull while project state is ${status.state}.`, status);
  const archive = await readSb3(loaded.paths.inputSb3);
  assertValid(archive.project, archive.zip, loaded.config.compatibility?.profiles);
  const backup = await snapshotProject(loaded, "pull");
  await replaceSourceFromArchive(loaded, archive);
  const state = await saveBaseline({ ...loaded, project: archive.project, direction: "pull" });
  return { backup, state, targets: archive.project.targets?.length || 0 };
};

const writeConflicts = async (loaded, conflicts) => {
  const directory = statePaths(loaded.paths).conflicts;
  await fs.rm(directory, { recursive: true, force: true });
  await fs.mkdir(directory, { recursive: true });
  for (const conflict of conflicts) await writeJson(path.join(directory, `${conflict.id}.json`), conflict);
};

export const mergeProject = async loaded => {
  const status = await getStatus(loaded);
  if (!["both-changed", "conflicted"].includes(status.state)) throw new ScratchSkillError("MERGE_STATE_INVALID", `Merge requires both-changed or conflicted state; got ${status.state}.`, status);
  const base = await readBaseProject(loaded.paths);
  if (!base) throw new ScratchSkillError("MERGE_BASE_MISSING", "Three-way merge requires a saved base project.");
  const source = (await sourceToProjectJson(loaded)).project;
  const archive = await readSb3(loaded.paths.inputSb3);
  assertValid(archive.project, archive.zip, loaded.config.compatibility?.profiles);
  const resolutionFile = statePaths(loaded.paths).resolutions;
  const resolutions = await pathExists(resolutionFile) ? await readJson(resolutionFile) : {};
  const merged = mergeProjects(base, source, archive.project, resolutions);
  if (!merged.clean) {
    await writeConflicts(loaded, merged.conflicts);
    return { merged: false, conflicts: merged.conflicts.length, conflictDirectory: statePaths(loaded.paths).conflicts };
  }
  const backup = await snapshotProject(loaded, "merge");
  // Use external ZIP assets plus source assets selected by metadata during the final compile.
  const tempZip = new (await import("jszip")).default();
  tempZip.file("project.json", JSON.stringify(merged.project));
  let sourceArchive = null;
  for (const target of merged.project.targets || []) {
    for (const asset of [...(target.costumes || []), ...(target.sounds || [])]) {
      const externalAsset = archive.zip.file(asset.md5ext);
      if (externalAsset) tempZip.file(asset.md5ext, await externalAsset.async("nodebuffer"));
      else {
        const sourceTarget = source.targets?.find(item => item.name === target.name);
        const sourceAsset = [...(sourceTarget?.costumes || []), ...(sourceTarget?.sounds || [])].find(item => item.md5ext === asset.md5ext);
        if (!sourceAsset) throw new ScratchSkillError("MERGE_ASSET_MISSING", `Merged asset ${asset.md5ext} is unavailable.`);
        if (!sourceArchive) sourceArchive = await readSb3((await buildProject(loaded)).file);
        const entry = sourceArchive.zip.file(asset.md5ext);
        if (!entry) throw new ScratchSkillError("MERGE_ASSET_MISSING", `Merged source asset ${asset.md5ext} is unavailable.`);
        tempZip.file(asset.md5ext, await entry.async("nodebuffer"));
      }
    }
  }
  await replaceSourceFromArchive(loaded, { project: merged.project, zip: tempZip });
  await fs.rm(statePaths(loaded.paths).conflicts, { recursive: true, force: true });
  await fs.rm(resolutionFile, { force: true });
  const state = await saveBaseline({ ...loaded, project: merged.project, direction: "merge" });
  return { merged: true, conflicts: 0, backup, state };
};

export const resolveConflict = async (loaded, { id, take, value }) => {
  const conflictFile = path.join(statePaths(loaded.paths).conflicts, `${id}.json`);
  if (!await pathExists(conflictFile)) throw new ScratchSkillError("CONFLICT_NOT_FOUND", `Conflict ${id} was not found.`);
  const conflict = await readJson(conflictFile);
  if (!["source", "external"].includes(take) && value === undefined) throw new ScratchSkillError("RESOLUTION_REQUIRED", "Choose --take source, --take external, or provide --value JSON.");
  const file = statePaths(loaded.paths).resolutions;
  const resolutions = await pathExists(file) ? await readJson(file) : {};
  resolutions[conflict.path] = value !== undefined ? { value } : { take };
  await writeJson(file, resolutions);
  return { id, path: conflict.path, resolution: resolutions[conflict.path], next: "run merge again" };
};

const loadExtensionCatalog = async loaded => {
  if (!loaded) {
    setProjectExtensionInfos([]);
    return;
  }
  const extensions = await listExtensions(loaded, { includeAvailable: false });
  setProjectExtensionInfos(extensions.installed.map(item => item.info).filter(Boolean));
};

export const blockSearch = async (query, loaded = null) => {
  await loadExtensionCatalog(loaded);
  return searchBlocks(query).map(item => ({ opcode: item.opcode, text: item.text, blockType: item.blockType }));
};
export const blockDescribe = async (opcode, loaded = null) => {
  await loadExtensionCatalog(loaded);
  return describeBlock(opcode);
};
export const extensionInspect = (loaded, candidate, options) => inspectExtension(loaded, candidate, options);
export const extensionRegister = (loaded, candidate, options) => registerExtension(loaded, candidate, options);
export const extensionAdd = (loaded, candidate, options) => addExtension(loaded, candidate, options);
export const extensionRemove = (loaded, id) => removeExtension(loaded, id);
export const extensionList = (loaded, options) => listExtensions(loaded, options);
export const extensionSearch = (loaded, query, options) => searchExtensions(loaded, query, options);
export const extensionDocs = (loaded, id, opcode) => getExtensionDocs(loaded, id, opcode);
export const extensionBlocks = (loaded, id) => getExtensionBlocks(loaded, id);
export const extensionSources = () => getExtensionSources();
export { getStatus };
