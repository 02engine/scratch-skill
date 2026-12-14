import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { loadProject } from "../config/load.js";
import { convertGandi, requireReady, validateArchive, verifyGandi } from "../gandi/convert.js";
import { fail } from "../project/errors.js";
import { sourceToProjectJson } from "../project/format.js";
import { pathExists, readJson, sha256 } from "../project/util.js";
import { readSb3, writeSb3 } from "../sb3/archive.js";
import { getStatus } from "../sync/state.js";

const object = value => value && typeof value === "object" && !Array.isArray(value);
async function readMap(file) {
  if (!file) return {};
  let map;
  try { map = await readJson(file); } catch (error) { fail("GANDI_MAPPING", "Cannot read JSON mapping.", { file, reason: error.code }); }
  if (!object(map) || Object.keys(map).some(k => !["extensions", "spineBatch"].includes(k)) ||
      ("extensions" in map && !object(map.extensions)) || ("spineBatch" in map && !object(map.spineBatch))) {
    fail("GANDI_MAPPING", "Expected an object with extensions and/or spineBatch.", { file });
  }
  return map;
}

async function sourceInput(directory) {
  const loaded = await loadProject(directory);
  const status = await getStatus(loaded);
  if (!["clean", "source-only", "uninitialized"].includes(status.state)) {
    fail("GANDI_SYNC", "Resolve external changes before compiling a Gandi copy.", status);
  }
  const { project, assetFiles } = await sourceToProjectJson(loaded);
  const attachments = (project.gandi?.assets || []).filter(a => !assetFiles.has(a.md5ext));
  if (attachments.length) fail("GANDI_MISSING_ASSET", "Convert the original SB3 directly to retain editor attachments.");
  return { project, assetFiles, input: loaded.configFile, defaultFile: loaded.paths.outputSb3, build: loaded.paths.build };
}

async function archiveInput(file) {
  const input = path.resolve(file);
  const { project, zip } = await readSb3(input);
  const repairs = [];
  // Some editor saves detach a hidden menu while its reporter is plugged in.
  // Reattach only a unique shadow reference; the graph validator checks the rest.
  for (const target of project.targets || []) {
    const owners = new Map();
    for (const [id, block] of Object.entries(target.blocks || {})) {
      for (const socket of Object.values(block.inputs || {})) {
        if (socket?.[0] !== 3 || typeof socket[2] !== "string") continue;
        const key = socket[2];
        if (owners.has(key)) fail("GANDI_SHARED_SHADOW", "Multiple owners for a menu shadow.", { target: target.name, key });
        owners.set(key, id);
      }
    }
    for (const [key, parent] of owners) {
      const menu = target.blocks[key];
      if (!menu?.shadow || menu.parent != null || !menu.opcode?.includes("_menu_") || menu.next) continue;
      Object.assign(menu, { parent, topLevel: false });
      delete menu.x;
      delete menu.y;
      repairs.push({ code: "GANDI_MENU_PARENT", target: target.name, key, parent });
    }
  }
  // Only discard a dangling editor JS entry when the same content-addressed
  // script is already registered by URL. Keep every real attachment intact.
  if (Array.isArray(project.gandi?.assets)) {
    const urls = new Set(Object.values(project.gandi.wildExtensions || {}).map(e => e.url));
    project.gandi.assets = project.gandi.assets.filter(a => {
      if (a.dataFormat !== "js" || !/^[a-f0-9]{32}$/.test(a.assetId) || a.md5ext !== a.assetId + ".js" ||
          zip.file(a.md5ext) || !urls.has("https://m.ccw.site/user_projects_assets/" + a.md5ext)) return true;
      repairs.push({ code: "GANDI_URL_ONLY_SCRIPT", file: a.md5ext });
      return false;
    });
  }
  validateArchive(project, zip, false);
  return { project, zip, input, defaultFile: input, repairs };
}

async function collectFiles(source) {
  if (source.assetFiles) return source.assetFiles;
  const files = new Map();
  for (const entry of Object.values(source.zip.files)) {
    if (entry.dir || entry.name === "project.json") continue;
    files.set(entry.name, await entry.async("nodebuffer"));
  }
  return files;
}

async function writeChecked(source, converted, map, output) {
  if (await pathExists(output)) fail("GANDI_OUTPUT_EXISTS", "Choose a new .sb3 path. Existing files are never replaced.", { output });
  const files = await collectFiles(source);
  const parent = source.build || os.tmpdir();
  await fs.mkdir(parent, { recursive: true });
  const temp = await fs.mkdtemp(path.join(parent, "gandi-"));
  const candidate = path.join(temp, "candidate.sb3");
  try {
    await writeSb3(candidate, converted, files);
    const archive = await readSb3(candidate);
    verifyGandi(archive, map);
    if (!isDeepStrictEqual(archive.project, JSON.parse(JSON.stringify(converted)))) fail("GANDI_REPACK", "Serialized project changed.");
    for (const [name, content] of files) {
      const entry = archive.zip.file(name);
      if (!entry || !content.equals(await entry.async("nodebuffer"))) fail("GANDI_REPACK", "Asset changed.", { name });
    }
    await fs.mkdir(path.dirname(output), { recursive: true });
    try { await fs.copyFile(candidate, output, fs.constants.COPYFILE_EXCL); }
    catch (error) {
      if (error.code === "EEXIST") fail("GANDI_OUTPUT_EXISTS", "Destination already exists.", { output });
      throw error;
    }
    return { file: output, bytes: archive.bytes.length, sha256: sha256(archive.bytes), filesChecked: files.size };
  } finally {
    await fs.rm(candidate, { force: true });
    await fs.rmdir(temp);
  }
}

export async function gandiCommand([action, file, ...rest], options) {
  const allowed = ["sb3", "map", "debug", "json", ...(action === "convert" ? ["project", "output", "dry-run"] : [])];
  const invalid = Object.keys(options).filter(k => !allowed.includes(k) ||
    (["debug", "json", "dry-run"].includes(k) ? options[k] !== true : typeof options[k] !== "string" || !options[k].trim()));
  if (!["convert", "verify"].includes(action) || rest.length || invalid.length || (file && options.sb3) ||
      ((file || options.sb3) && options.project) || (action === "verify" && !(file || options.sb3))) {
    fail("GANDI_USAGE", "Use gandi convert [file.sb3 | --project dir] [--map file.json] [--output new.sb3] [--dry-run], or gandi verify file.sb3 [--map file.json].", { invalid });
  }
  const input = file || options.sb3;
  const map = await readMap(options.map);
  if (action === "verify") {
    const archive = await readSb3(input);
    return { action, file: path.resolve(input), sha256: sha256(archive.bytes), ...verifyGandi(archive, map) };
  }
  const source = input ? await archiveInput(input) : await sourceInput(options.project || process.cwd());
  if (!input) validateArchive(source.project, null, false);
  const parsed = path.parse(source.defaultFile);
  const output = path.resolve(options.output || path.join(parsed.dir, parsed.name + "-Gandi.sb3"));
  if (path.extname(output).toLowerCase() !== ".sb3" || [source.input, source.defaultFile].some(f => !path.relative(f, output))) {
    fail("GANDI_OUTPUT", "Write a separate .sb3, never the input or the 02Engine release.", { output });
  }
  const { project, report } = convertGandi(source.project, map);
  const result = { action, input: source.input, output, dryRun: !!options["dry-run"], repairs: source.repairs || [], ...report };
  if (result.dryRun) return result;
  requireReady(report);
  return { ...result, ...await writeChecked(source, project, map, output) };
}
