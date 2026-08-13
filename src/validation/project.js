import { validateBlockGraph, validateRuntimeBroadcastBlocks, validateSerializedBroadcastSchema } from "../vendor/block-graph.js";
import { deserializeBlocks } from "../sb3/blocks.js";

const allowedAudio = new Set(["wav", "wave", "mp3"]);

export const validateProjectJson = (project, options = {}) => {
  const errors = [];
  const warnings = [];
  if (!project || typeof project !== "object") return { valid: false, errors: [{ code: "INVALID_PROJECT", message: "project.json must be an object." }], warnings };
  if (!Array.isArray(project.targets) || project.targets.length === 0) errors.push({ code: "MISSING_TARGETS", message: "Project must contain at least one target." });
  const stages = (project.targets || []).filter(target => target?.isStage === true);
  if (stages.length !== 1) errors.push({ code: "INVALID_STAGE_COUNT", message: `Project must contain exactly one stage; got ${stages.length}.` });
  const targetIds = new Set();
  const targetNames = new Set();
  const declaredExtensions = new Set(project.extensions || []);
  for (const [targetIndex, target] of (project.targets || []).entries()) {
    if (!target || typeof target !== "object") continue;
    if (!target.name) errors.push({ code: "TARGET_NAME", targetIndex, message: "Target name is required." });
    if (targetNames.has(target.name)) errors.push({ code: "DUPLICATE_TARGET_NAME", target: target.name, message: "Target names must be unique." });
    targetNames.add(target.name);
    if (target.id) {
      if (targetIds.has(target.id)) errors.push({ code: "DUPLICATE_TARGET_ID", targetId: target.id, message: "Target IDs must be unique." });
      targetIds.add(target.id);
    }
    const hydrated = deserializeBlocks(target.blocks || {}, target.id || target.name || String(targetIndex));
    const graph = validateBlockGraph(hydrated);
    for (const error of graph.errors) errors.push({ code: `BLOCK_${error.code.toUpperCase()}`, target: target.name, ...error });
    const runtimeBroadcast = validateRuntimeBroadcastBlocks(hydrated);
    for (const error of runtimeBroadcast.errors) errors.push({ code: "BROADCAST_RUNTIME", target: target.name, ...error });
    const costumeCount = Array.isArray(target.costumes) ? target.costumes.length : 0;
    if (costumeCount === 0) warnings.push({ code: "NO_COSTUMES", target: target.name, message: "Target has no costumes." });
    if (costumeCount && (!Number.isInteger(target.currentCostume) || target.currentCostume < 0 || target.currentCostume >= costumeCount)) {
      errors.push({ code: "CURRENT_COSTUME_RANGE", target: target.name, message: `currentCostume ${target.currentCostume} is outside 0..${costumeCount - 1}.` });
    }
    for (const sound of target.sounds || []) {
      if (options.profiles?.includes("gandi") && !allowedAudio.has(String(sound.dataFormat || "").toLowerCase())) {
        errors.push({ code: "GANDI_AUDIO_FORMAT", target: target.name, sound: sound.name, message: `Gandi does not accept .${sound.dataFormat} audio.` });
      }
      if (sound.md5ext !== `${sound.assetId}.${sound.dataFormat}`) errors.push({ code: "SOUND_METADATA", target: target.name, sound: sound.name, message: "Sound md5ext is inconsistent." });
      if (sound.assetId && !/^[a-f0-9]{32}$/i.test(String(sound.assetId))) errors.push({ code: "SOUND_ASSET_ID", target: target.name, sound: sound.name, message: "Sound assetId must be an MD5 hash." });
    }
    for (const costume of target.costumes || []) {
      if (costume.md5ext !== `${costume.assetId}.${costume.dataFormat}`) errors.push({ code: "COSTUME_METADATA", target: target.name, costume: costume.name, message: "Costume md5ext is inconsistent." });
      if (costume.assetId && !/^[a-f0-9]{32}$/i.test(String(costume.assetId))) errors.push({ code: "COSTUME_ASSET_ID", target: target.name, costume: costume.name, message: "Costume assetId must be an MD5 hash." });
      if (!Number.isFinite(Number(costume.rotationCenterX)) || !Number.isFinite(Number(costume.rotationCenterY))) errors.push({ code: "COSTUME_CENTER", target: target.name, costume: costume.name, message: "Costume rotation center must be numeric." });
    }
    for (const block of Object.values(target.blocks || {})) {
      if (Array.isArray(block) || !block || typeof block !== "object") continue;
      const prefix = String(block.opcode || "").split("_")[0];
      if (prefix && !["argument", "colour", "control", "data", "event", "looks", "math", "motion", "operator", "procedures", "sensing", "sound"].includes(prefix)) declaredExtensions.add(prefix);
    }
  }
  if (!Array.isArray(project.extensions)) warnings.push({ code: "EXTENSIONS_MISSING", message: "Project has no extensions array; it will be emitted as an empty array." });
  if (options.profiles?.includes("gandi")) {
    for (const extension of declaredExtensions) if (!["canvas", "json", "sound", "pen"].some(name => extension.toLowerCase().includes(name))) warnings.push({ code: "GANDI_EXTENSION_REVIEW", extension, message: "Extension is not a known bundled Gandi profile extension; verify it before import." });
  }
  const broadcast = validateSerializedBroadcastSchema(project);
  for (const error of broadcast.errors) errors.push({ code: "BROADCAST_SCHEMA", ...error });
  return { valid: errors.length === 0, errors, warnings };
};

export const validateZipAssets = (project, zip) => {
  const errors = [];
  for (const target of project.targets || []) {
    for (const asset of [...(target.costumes || []), ...(target.sounds || [])]) {
      if (!zip.file(asset.md5ext)) errors.push({ code: "MISSING_ASSET", target: target.name, asset: asset.name, file: asset.md5ext, message: `SB3 is missing ${asset.md5ext}.` });
      else if (asset.assetId && asset.dataFormat) {
        const entry = zip.file(asset.md5ext);
        if (entry && !asset.md5ext.toLowerCase().endsWith(`.${String(asset.dataFormat).toLowerCase()}`)) errors.push({ code: "ASSET_EXTENSION", target: target.name, asset: asset.name, message: "Asset md5ext extension does not match dataFormat." });
      }
    }
  }
  return errors;
};

export const validateSourceAssets = async (project, root) => {
  const errors = [];
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  for (const target of project.targets || []) {
    for (const asset of [...(target.costumes || []), ...(target.sounds || [])]) {
      if (!asset.file) continue;
      const file = path.resolve(root, asset.file);
      try { await fs.access(file); } catch { errors.push({ code: "SOURCE_ASSET_MISSING", target: target.name, asset: asset.name, file: asset.file, message: "Source asset file is missing." }); }
    }
  }
  return errors;
};
