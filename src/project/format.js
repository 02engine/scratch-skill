import fs from "node:fs/promises";
import path from "node:path";
import { jsToJsonWithComments, jsonToJs } from "../vendor/converter.js";
import { setProjectExtensionInfos } from "../vendor/catalog.js";
import { listExtensions } from "../extensions/registry.js";
import { deserializeBlocks, extensionIdsFromBlocks, serializeBlocks } from "../sb3/blocks.js";
import { md5, pathExists, readJson, slugify, stableId, walkFiles, writeJson } from "./util.js";
import { ScratchSkillError } from "./errors.js";

const targetMetaKeys = [
  "id", "name", "isStage", "currentCostume", "volume", "layerOrder", "tempo",
  "videoTransparency", "videoState", "textToSpeechLanguage", "visible", "x", "y",
  "size", "direction", "draggable", "rotationStyle"
];

const copyKeys = (source, keys) => Object.fromEntries(keys.filter(key => Object.prototype.hasOwnProperty.call(source, key)).map(key => [key, structuredClone(source[key])]));
const toPosix = value => value.replaceAll("\\", "/");

const commentsByBlock = comments => Object.fromEntries(Object.values(comments || {}).filter(comment => comment?.blockId).map(comment => [comment.blockId, comment.text || ""]));

const scriptName = (block, index) => {
  const opcode = String(block?.opcode || "script").replace(/^event_/, "").replace(/^control_/, "");
  return `${String(index + 1).padStart(2, "0")}-${slugify(opcode, "script")}`;
};

const reachableIds = (blocks, rootId) => {
  const found = new Set();
  const visit = id => {
    if (!id || found.has(id) || !blocks[id]) return;
    found.add(id);
    visit(blocks[id].next);
    for (const input of Object.values(blocks[id].inputs || {})) {
      visit(input.block);
      if (input.shadow !== input.block) visit(input.shadow);
    }
  };
  visit(rootId);
  return found;
};

const splitScripts = (hydrated, comments) => {
  const top = Object.values(hydrated).filter(block => block.topLevel).sort((a, b) => (a.y - b.y) || (a.x - b.x) || a.id.localeCompare(b.id));
  return top.map((hat, index) => {
    const ids = reachableIds(hydrated, hat.id);
    const blocks = [...ids].map(id => hydrated[id]);
    const code = jsonToJs(blocks, {
      includeBlockIds: true,
      includePosition: true,
      includeFieldMetadata: true,
      commentsByBlockId: comments
    });
    return { name: scriptName(hat, index), hatId: hat.id, code };
  });
};

const uniqueFileName = (used, name, extension) => {
  const base = slugify(name, "asset");
  let candidate = `${base}.${extension}`;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) candidate = `${base}-${suffix++}.${extension}`;
  used.add(candidate.toLowerCase());
  return candidate;
};

export const projectJsonToSource = async ({ project, zip, root, paths }) => {
  await fs.mkdir(paths.source, { recursive: true });
  await fs.mkdir(paths.assets, { recursive: true });
  const projectMeta = structuredClone(project);
  delete projectMeta.targets;
  projectMeta.targetOrder = [];
  const sourceMap = { format: "scratch-source-map/v1", targets: {} };

  const summary = [];
  const usedTargetDirs = new Set();
  for (const [targetIndex, target] of (project.targets || []).entries()) {
    const targetId = target.id || stableId("target", target.isStage ? "stage" : target.name, targetIndex);
    projectMeta.targetOrder.push(targetId);
    let directoryName = target.isStage ? "stage" : slugify(target.name, `sprite-${targetIndex}`);
    let suffix = 2;
    while (usedTargetDirs.has(directoryName.toLowerCase())) directoryName = `${slugify(target.name, "sprite")}-${suffix++}`;
    usedTargetDirs.add(directoryName.toLowerCase());
    const targetDir = target.isStage ? path.join(paths.source, "stage") : path.join(paths.source, "sprites", directoryName);
    const scriptsDir = path.join(targetDir, "scripts");
    await fs.mkdir(scriptsDir, { recursive: true });

    const assetRecords = { costumes: [], sounds: [] };
    for (const [kind, entries] of [["costumes", target.costumes || []], ["sounds", target.sounds || []]]) {
      const usedFiles = new Set();
      for (const asset of entries) {
        const extension = String(asset.dataFormat || path.extname(asset.md5ext || "").slice(1) || "bin").toLowerCase();
        const fileName = uniqueFileName(usedFiles, asset.name, extension);
        const assetDir = path.join(paths.assets, kind, target.isStage ? "stage" : directoryName);
        const assetFile = path.join(assetDir, fileName);
        const zipEntry = zip.file(asset.md5ext || `${asset.assetId}.${extension}`);
        if (!zipEntry) throw new ScratchSkillError("MISSING_SB3_ASSET", `SB3 asset ${asset.md5ext} is missing.`, { target: target.name, asset: asset.name });
        await fs.mkdir(assetDir, { recursive: true });
        await fs.writeFile(assetFile, await zipEntry.async("nodebuffer"));
        assetRecords[kind].push({
          ...structuredClone(asset),
          id: asset.id || stableId(targetId, kind, asset.name, asset.assetId),
          file: toPosix(path.relative(root, assetFile))
        });
      }
    }

    const knownTargetKeys = new Set([...targetMetaKeys, "variables", "lists", "broadcasts", "blocks", "comments", "costumes", "sounds"]);
    const raw = Object.fromEntries(Object.entries(target).filter(([key]) => !knownTargetKeys.has(key)).map(([key, value]) => [key, structuredClone(value)]));
    const targetMeta = {
      format: "scratch-target/v1",
      ...copyKeys({ ...target, id: targetId }, targetMetaKeys),
      costumes: assetRecords.costumes,
      sounds: assetRecords.sounds,
      raw
    };
    await writeJson(path.join(targetDir, "target.json"), targetMeta);
    await writeJson(path.join(targetDir, "data.json"), {
      variables: Object.entries(target.variables || {}).map(([id, value]) => ({ id, name: value[0], initialValue: value[1], cloud: value[2] === true })),
      lists: Object.entries(target.lists || {}).map(([id, value]) => ({ id, name: value[0], initialValue: value[1] })),
      broadcasts: Object.entries(target.broadcasts || {}).map(([id, name]) => ({ id, name }))
    });
    const hydrated = deserializeBlocks(target.blocks || {}, targetId);
    const scripts = splitScripts(hydrated, commentsByBlock(target.comments));
    sourceMap.targets[targetId] = { name: target.name, directory: toPosix(path.relative(root, targetDir)), scripts: [] };
    for (const script of scripts) {
      await fs.writeFile(path.join(scriptsDir, `${script.name}.scratch.js`), `// @script ${script.name}\n${script.code.trim()}\n`, "utf8");
      sourceMap.targets[targetId].scripts.push({ name: script.name, hatId: script.hatId, file: toPosix(path.relative(root, path.join(scriptsDir, `${script.name}.scratch.js`))), blockIds: [...reachableIds(hydrated, script.hatId)] });
    }
    const detachedComments = Object.fromEntries(Object.entries(target.comments || {}).filter(([, comment]) => !comment?.blockId));
    await writeJson(path.join(targetDir, "workspace.json"), { detachedComments });
    summary.push({ id: targetId, name: target.name, isStage: target.isStage === true, scripts: scripts.length, costumes: assetRecords.costumes.length, sounds: assetRecords.sounds.length, directory: toPosix(path.relative(root, targetDir)) });
  }
  await writeJson(paths.projectMeta, projectMeta);
  await writeJson(path.join(paths.sync, "source-map.json"), sourceMap);
  return summary;
};

const dataMaps = data => ({
  variables: Object.fromEntries((data.variables || []).map(item => [item.id, item.cloud ? [item.name, item.initialValue ?? 0, true] : [item.name, item.initialValue ?? 0]])),
  lists: Object.fromEntries((data.lists || []).map(item => [item.id, [item.name, Array.isArray(item.initialValue) ? item.initialValue : []]])),
  broadcasts: Object.fromEntries((data.broadcasts || []).map(item => [item.id, item.name]))
});

const symbolIndexes = (stage, target) => {
  const index = (source, type) => new Map(Object.entries(source || {}).map(([id, value]) => [String(value[0]), { id, type }]));
  return {
    localVariables: index(target.variables, ""),
    localLists: index(target.lists, "list"),
    globalVariables: index(stage.variables, ""),
    globalLists: index(stage.lists, "list"),
    broadcasts: new Map(Object.entries(stage.broadcasts || {}).map(([id, name]) => [name, { id, type: "broadcast_msg" }]))
  };
};

const bindSymbols = (blocks, stage, target) => {
  const symbols = symbolIndexes(stage, target);
  const declared = new Set([
    ...Object.keys(stage.variables || {}), ...Object.keys(stage.lists || {}), ...Object.keys(stage.broadcasts || {}),
    ...Object.keys(target.variables || {}), ...Object.keys(target.lists || {})
  ]);
  for (const block of Object.values(blocks)) {
    for (const [name, field] of Object.entries(block.fields || {})) {
      const type = field.variableType ?? (name === "LIST" ? "list" : name === "VARIABLE" ? "" : name === "BROADCAST_OPTION" ? "broadcast_msg" : null);
      if (type === null) continue;
      if (field.id && declared.has(field.id)) continue;
      let symbol;
      if (type === "broadcast_msg") symbol = symbols.broadcasts.get(String(field.value));
      else if (type === "list") symbol = field.scope === "global" ? symbols.globalLists.get(String(field.value)) : symbols.localLists.get(String(field.value)) || symbols.globalLists.get(String(field.value));
      else symbol = field.scope === "global" ? symbols.globalVariables.get(String(field.value)) : symbols.localVariables.get(String(field.value)) || symbols.globalVariables.get(String(field.value));
      if (!symbol) throw new ScratchSkillError("UNDECLARED_SYMBOL", `Undeclared ${type === "list" ? "list" : type === "broadcast_msg" ? "broadcast" : "variable"} ${JSON.stringify(field.value)}.`, { target: target.name, blockId: block.id, field: name });
      field.id = symbol.id;
      field.variableType = type;
    }
  }
};

const commentsFromParsed = (parsed, targetId) => Object.fromEntries((parsed.comments || []).map((comment, index) => {
  const id = stableId(targetId, "comment", comment.blockId, index);
  return [id, { blockId: comment.blockId, x: comment.x || 0, y: comment.y || 0, width: comment.width || 200, height: comment.height || 160, minimized: comment.minimized === true, text: comment.text || "" }];
}));

const buildAssets = async (root, entries) => {
  const records = [];
  const files = new Map();
  for (const entry of entries || []) {
    const file = path.resolve(root, entry.file);
    if (!await pathExists(file)) throw new ScratchSkillError("ASSET_FILE_MISSING", `Asset file does not exist: ${entry.file}`, { entry });
    const bytes = await fs.readFile(file);
    const dataFormat = path.extname(file).slice(1).toLowerCase() || String(entry.dataFormat || "bin");
    const assetId = md5(bytes);
    const md5ext = `${assetId}.${dataFormat}`;
    files.set(md5ext, bytes);
    const result = { ...structuredClone(entry), assetId, dataFormat, md5ext };
    delete result.file;
    delete result.id;
    records.push(result);
  }
  return { records, files };
};

export const sourceToProjectJson = async ({ root, paths, config }) => {
  const extensions = await listExtensions({ root, paths }, { includeAvailable: false });
  setProjectExtensionInfos(extensions.installed.map(item => item.info).filter(Boolean));
  const projectMeta = await readJson(paths.projectMeta);
  const sourceTargets = [];
  const stageDir = path.join(paths.source, config.targets?.stage || "stage");
  if (await pathExists(path.join(stageDir, "target.json"))) sourceTargets.push(stageDir);
  const spritesRoot = path.join(paths.source, config.targets?.spritesRoot || "sprites");
  if (await pathExists(spritesRoot)) {
    for (const entry of await fs.readdir(spritesRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && await pathExists(path.join(spritesRoot, entry.name, "target.json"))) sourceTargets.push(path.join(spritesRoot, entry.name));
    }
  }
  if (!sourceTargets.length) throw new ScratchSkillError("NO_SOURCE_TARGETS", "No target.json files were found in the source directory.");

  const targets = [];
  const assetFiles = new Map();
  for (const targetDir of sourceTargets) {
    const meta = await readJson(path.join(targetDir, "target.json"));
    const data = await readJson(path.join(targetDir, "data.json"));
    const target = { ...(meta.raw || {}), ...copyKeys(meta, targetMetaKeys), ...dataMaps(data), blocks: {}, comments: {} };
    const scripts = await walkFiles(path.join(targetDir, "scripts"), file => file.endsWith(".scratch.js"));
    const source = (await Promise.all(scripts.map(file => fs.readFile(file, "utf8")))).join("\n\n");
    const parsed = jsToJsonWithComments(source, { validate: true, seed: `${config.projectId}:${meta.id}` });
    target._hydratedBlocks = Object.fromEntries(parsed.blocks.map(block => [block.id, block]));
    target.comments = commentsFromParsed(parsed, meta.id);
    const costumeAssets = await buildAssets(root, meta.costumes || []);
    const soundAssets = await buildAssets(root, meta.sounds || []);
    target.costumes = costumeAssets.records;
    target.sounds = soundAssets.records;
    for (const [name, bytes] of [...costumeAssets.files, ...soundAssets.files]) assetFiles.set(name, bytes);
    const workspaceFile = path.join(targetDir, "workspace.json");
    if (await pathExists(workspaceFile)) Object.assign(target.comments, (await readJson(workspaceFile)).detachedComments || {});
    targets.push(target);
  }
  const stage = targets.find(target => target.isStage);
  if (!stage) throw new ScratchSkillError("SOURCE_STAGE_MISSING", "Source project has no stage target.");
  for (const target of targets) {
    bindSymbols(target._hydratedBlocks, stage, target);
    target.blocks = serializeBlocks(target._hydratedBlocks);
    delete target._hydratedBlocks;
  }
  const order = new Map((projectMeta.targetOrder || []).map((id, index) => [id, index]));
  targets.sort((a, b) => (a.isStage ? -1 : b.isStage ? 1 : (order.get(a.id) ?? 9999) - (order.get(b.id) ?? 9999)));
  const project = { ...structuredClone(projectMeta), targets };
  delete project.targetOrder;
  project.extensions = [...new Set([...(project.extensions || []), ...targets.flatMap(target => extensionIdsFromBlocks(target.blocks))])];
  project.meta ||= { semver: "3.0.0", vm: "3.0.0", agent: "scratch-skill/0.1.0" };
  return { project, assetFiles };
};
