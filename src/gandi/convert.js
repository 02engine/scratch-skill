import { isDeepStrictEqual } from "node:util";
import { fail } from "../project/errors.js";
import { stableId } from "../project/util.js";
import { validateProjectJson, validateZipAssets } from "../validation/project.js";
import { adaptProcedures } from "./procedures.js";
import { registerExtensions } from "./extensions.js";
import { adaptSpine } from "./spine.js";
import { adaptBatch } from "./batch.js";

export function validateArchive(project, zip, gandi = true) {
  const { errors, warnings } = validateProjectJson(project, { profiles: gandi ? ["gandi"] : [] });
  if (zip) {
    errors.push(...validateZipAssets(project, zip));
    for (const asset of project.gandi?.assets || []) {
      if (asset.md5ext && !zip.file(asset.md5ext)) errors.push({ code: "GANDI_MISSING_ASSET", file: asset.md5ext });
    }
  }
  if (errors.length) fail("VALIDATION_FAILED", "Invalid project graph or assets.", { count: errors.length, errors: errors.slice(0, 12) });
  return warnings;
}

function prepareTargets(targets) {
  const ordered = [...targets].sort((a, b) => Number(b.isStage) - Number(a.isStage) || (a.layerOrder ?? 0) - (b.layerOrder ?? 0));
  const used = new Set();
  ordered.forEach((t, index) => {
    t.layerOrder = index;
    t.frames ??= {};
    t.extractProperties ??= {};
    delete t.id;
    for (const kind of ["costumes", "sounds"]) (t[kind] || []).forEach((item, i) => {
      if (!item.id || used.has(item.id)) item.id = stableId("gandi.asset", t.name, kind, String(i), item.name);
      if (used.has(item.id)) fail("GANDI_ID_COLLISION", "Duplicate Gandi asset ID.", { target: t.name, kind, i });
      used.add(item.id);
    });
    for (const b of Object.values(t.blocks)) {
      if (Array.isArray(b)) continue;
      b.hidden ??= false;
      b.locked ??= false;
    }
  });
  return used.size;
}

// Operate on an isolated IR. The editor's original zip and the source sync baseline are read-only.
export function convertGandi(original, { extensions = {}, spineBatch } = {}) {
  const project = structuredClone(original);
  const warnings = [];
  const registration = registerExtensions(project, extensions, warnings);
  project.meta = { ...project.meta, semver: "3.0.0", vm: "0.2.0", agent: "", platform: { name: "Gandi", url: "https://getgandi.com/" } };
  const batch = adaptBatch(project, spineBatch, warnings);
  const spine = adaptSpine(project.targets);
  const procedures = adaptProcedures(project.targets);
  const assets = prepareTargets(project.targets);
  warnings.push(...validateArchive(project));
  const report = { targets: project.targets.length, assets, procedures, extensions: registration, spine: { ...spine, batch },
    warnings, runtimeTested: false, ready: !registration.missing.length && !batch.requiresPlan };
  return { project, report };
}

export function requireReady(report) {
  if (report.extensions.missing.length) fail("GANDI_EXTENSION_MAPPING", "Map each unresolved ID to a compatible HTTPS implementation or a confirmed Gandi builtin via --map.", { missing: report.extensions.missing });
  if (report.spine.batch.requiresPlan) fail("GANDI_SPINE_BATCH", "Sequential clone loads may clear earlier textures. Supply a reviewed spineBatch plan; see references/gandi.md.", report.spine.batch);
}

// Re-applying the target adapter must not silently repair a broken file during verification.
export function verifyGandi(archive, options = {}) {
  const p = archive.project;
  validateArchive(p, archive.zip);
  if (p.meta?.platform?.name !== "Gandi" || p.meta.platform.url !== "https://getgandi.com/" || p.meta.semver !== "3.0.0") {
    fail("GANDI_PLATFORM", "Expected a Gandi SB3 with platform metadata.");
  }
  const { project, report } = convertGandi(p, { extensions: options.extensions });
  requireReady(report);
  for (const key of ["extensions", "extensionURLs", "gandi"]) {
    if (!isDeepStrictEqual(p[key] ?? {}, project[key])) fail("GANDI_REGISTRATION", "Extension registries disagree.", { key });
  }
  for (const [i, t] of p.targets.entries()) {
    const normalized = project.targets[i];
    for (const key of ["layerOrder", "frames", "extractProperties", "costumes", "sounds", "blocks"]) {
      if (!isDeepStrictEqual(t[key], normalized[key])) {
        const id = key === "blocks" ? Object.keys(t.blocks).find(k => !isDeepStrictEqual(t.blocks[k], normalized.blocks[k])) : undefined;
        fail("GANDI_NOT_NORMALIZED", "Gandi structure differs from the converted form.", { target: t.name, key, id });
      }
    }
  }
  return report;
}
