import fs from "node:fs/promises";
import path from "node:path";
import catalog from "../vendor/scratch-blocks.json" with { type: "json" };
import { analyzeExtensionSource, normalizeExtensionInfo } from "./analyzer.js";
import { fetchProviderCatalog, fetchText, listExtensionSources, lookupCcwExtension, searchProviderCatalog } from "./providers.js";
import { ScratchSkillError } from "../project/errors.js";
import { pathExists, readJson, sha256, slugify, writeJson } from "../project/util.js";

const builtinMetadata = {
  music: ["Music", "Play instruments and drums."],
  pen: ["Pen", "Draw using sprite-controlled pen blocks."],
  videoSensing: ["Video Sensing", "Sense motion using a camera."],
  text2speech: ["Text to Speech", "Speak text aloud."],
  translate: ["Translate", "Translate text between languages."],
  speech2text: ["Speech to Text", "Recognize speech input."],
  wedo2: ["LEGO WeDo 2.0", "Control LEGO WeDo 2.0 hardware."],
  microbit: ["micro:bit", "Control and sense with micro:bit."],
  boost: ["LEGO BOOST", "Control LEGO BOOST hardware."],
  gdx_for: ["Vernier Go Direct Force & Acceleration", "Read Vernier sensors."],
  ev3: ["LEGO MINDSTORMS EV3", "Control EV3 hardware."],
  makeymakey: ["Makey Makey", "Use Makey Makey key inputs."]
};

const contextFor = input => {
  if (typeof input === "string") {
    const root = path.resolve(input);
    return { root, extensions: path.join(root, "extensions"), projectMeta: path.join(root, "src", "project.json") };
  }
  return { root: input.root, extensions: input.paths.extensions, projectMeta: input.paths.projectMeta };
};

const registryFile = input => path.join(contextFor(input).extensions, "registry.json");
const emptyRegistry = () => ({ format: "scratch-extension-registry/v2", extensions: [] });

const builtinInfo = id => {
  const entry = catalog.categories?.extensions?.[id];
  if (!entry) return null;
  const [name, description] = builtinMetadata[id] || [id, ""];
  return normalizeExtensionInfo({ id, name, description, blocks: entry.blocks || [], menus: entry.menus || {} });
};

export const listBuiltinExtensions = () => Object.keys(catalog.categories?.extensions || {}).sort().map(id => {
  const info = builtinInfo(id);
  return { id, name: info.name, description: info.description, source: "builtin", kind: "builtin", blockCount: info.blocks.length, info };
});

const normalizeRegistry = registry => ({
  format: "scratch-extension-registry/v2",
  extensions: (registry?.extensions || []).map(item => ({ ...item, info: item.info || null })).sort((a, b) => a.id.localeCompare(b.id))
});

export const readExtensionRegistry = async input => {
  const file = registryFile(input);
  return await pathExists(file) ? normalizeRegistry(await readJson(file)) : emptyRegistry();
};

const saveRegistry = async (input, registry) => writeJson(registryFile(input), normalizeRegistry(registry));

const readProjectMeta = async input => {
  const file = contextFor(input).projectMeta;
  if (!await pathExists(file)) throw new ScratchSkillError("PROJECT_META_MISSING", "Project source metadata is missing; initialize or import the project first.", { file });
  return { file, value: await readJson(file) };
};

const decodeEmbeddedExtension = value => {
  const match = String(value || "").match(/^data:text\/javascript(?:;charset=[^;,]+)?;base64,(.+)$/i);
  if (!match) return null;
  try { return Buffer.from(match[1], "base64").toString("utf8"); }
  catch { return null; }
};

const projectExtensionRecords = async input => {
  const { value } = await readProjectMeta(input);
  return (value.extensions || []).map(id => {
    const builtin = builtinInfo(id);
    if (builtin) return { id, name: builtin.name, description: builtin.description, source: "builtin", kind: "builtin", sourceHash: null, file: null, info: builtin, imported: true };
    const url = value.extensionURLs?.[id] || null;
    const embedded = decodeEmbeddedExtension(url);
    const analyzed = embedded ? analyzeExtensionSource(embedded, { file: `embedded:${id}` }) : null;
    return {
      id,
      name: analyzed?.info?.name || id,
      description: analyzed?.info?.description || "",
      source: "imported",
      kind: embedded ? "embedded" : "remote-reference",
      sourceUrl: embedded ? null : url,
      sourceHash: analyzed?.sourceHash || null,
      file: null,
      info: analyzed?.info || null,
      opcodes: analyzed?.opcodes || [],
      warnings: analyzed?.warnings || (url ? [] : ["The project declares this extension without a source URL."]),
      imported: true
    };
  });
};

const attachToProject = async (input, record, sourceText = null) => {
  const { file, value } = await readProjectMeta(input);
  value.extensions = [...new Set([...(value.extensions || []), record.id])].sort();
  if (sourceText !== null) {
    value.extensionURLs ||= {};
    value.extensionURLs[record.id] = `data:text/javascript;base64,${Buffer.from(sourceText, "utf8").toString("base64")}`;
  }
  await writeJson(file, value);
};

const detachFromProject = async (input, id) => {
  const { file, value } = await readProjectMeta(input);
  value.extensions = (value.extensions || []).filter(item => item !== id);
  if (value.extensionURLs) {
    delete value.extensionURLs[id];
    if (Object.keys(value.extensionURLs).length === 0) delete value.extensionURLs;
  }
  await writeJson(file, value);
};

const resolveRegistered = async (input, id) => {
  const registry = await readExtensionRegistry(input);
  const registered = registry.extensions.find(item => item.id === id);
  if (registered) return registered;
  return (await projectExtensionRecords(input)).find(item => item.id === id) || null;
};

const inspectSource = (source, file, extra = {}) => {
  const analyzed = analyzeExtensionSource(source, { file });
  const info = analyzed.info;
  return {
    ...extra,
    id: info?.id || extra.id || slugify(path.basename(file || "extension", path.extname(file || "")), "extension"),
    name: info?.name || extra.name || extra.id || "Extension",
    description: info?.description || extra.description || "",
    file,
    sourceHash: analyzed.sourceHash,
    parseable: analyzed.parseable,
    opcodes: analyzed.opcodes,
    urls: [...new Set([...source.matchAll(/https?:\/\/[^"'\s)]+/g)].map(match => match[0]))].sort(),
    info,
    warnings: analyzed.warnings
  };
};

const resolveFile = (input, candidate) => path.isAbsolute(candidate) ? candidate : path.resolve(contextFor(input).root, candidate);
const isOwnedVendorFile = (input, file) => {
  const vendorRoot = path.resolve(contextFor(input).extensions, "vendor");
  const relative = path.relative(vendorRoot, path.resolve(file));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
};

export const inspectExtension = async (input, candidate, options = {}) => {
  if (!candidate) throw new ScratchSkillError("ARGUMENT_REQUIRED", "extension inspect requires an extension id, file, or URL.");
  const registered = await resolveRegistered(input, candidate);
  if (registered) return registered;
  const builtin = builtinInfo(candidate);
  if (builtin) return { id: candidate, name: builtin.name, description: builtin.description, source: "builtin", kind: "builtin", parseable: true, opcodes: builtin.blocks.map(block => block.opcode), info: builtin, warnings: [] };
  if (/^https?:\/\//i.test(candidate)) return inspectSource(await fetchText(candidate, options), candidate, { sourceUrl: candidate });
  const file = resolveFile(input, candidate);
  if (!await pathExists(file)) throw new ScratchSkillError("EXTENSION_NOT_FOUND", `Extension was not found: ${candidate}.`, { candidate });
  const source = await fs.readFile(file, "utf8");
  return inspectSource(source, path.relative(contextFor(input).root, file).replaceAll("\\", "/"));
};

const selectRemote = async (source, id, options) => {
  if (source === "ccw") return lookupCcwExtension(id, options);
  const catalogEntries = await fetchProviderCatalog(source, options);
  const needle = String(id).toLowerCase();
  const exact = catalogEntries.find(item => String(item.id).toLowerCase() === needle || String(item.name).toLowerCase() === needle);
  if (!exact) throw new ScratchSkillError("EXTENSION_NOT_FOUND", `Extension ${id} was not found in ${source}.`, { id, source });
  return exact;
};

export const addExtension = async (input, candidate, { source = null, name = null, fetchImpl, timeoutMs } = {}) => {
  if (!candidate) throw new ScratchSkillError("ARGUMENT_REQUIRED", "extension add requires an id, file, or URL.");
  const builtin = source === "builtin" || (!source && builtinInfo(candidate));
  if (builtin) {
    const info = builtinInfo(candidate);
    if (!info) throw new ScratchSkillError("EXTENSION_NOT_FOUND", `Unknown builtin extension: ${candidate}.`, { available: listBuiltinExtensions().map(item => item.id) });
    const record = { id: candidate, name: info.name, description: info.description, source: "builtin", kind: "builtin", sourceHash: null, file: null, info, addedAt: new Date().toISOString() };
    const registry = await readExtensionRegistry(input);
    registry.extensions = registry.extensions.filter(item => item.id !== record.id).concat(record);
    await saveRegistry(input, registry);
    await attachToProject(input, record);
    return record;
  }

  const fetchOptions = { fetchImpl, timeoutMs };
  let remote = null;
  let sourceText;
  let sourceLabel;
  if (source && !["file", "url"].includes(source)) {
    remote = await selectRemote(source, candidate, fetchOptions);
    sourceText = await fetchText(remote.url, fetchOptions);
    sourceLabel = remote.url;
  } else if (source === "url" || /^https?:\/\//i.test(candidate)) {
    sourceLabel = candidate;
    sourceText = await fetchText(candidate, fetchOptions);
  } else {
    const sourceFile = resolveFile(input, candidate);
    if (!await pathExists(sourceFile)) throw new ScratchSkillError("EXTENSION_NOT_FOUND", `Extension file does not exist: ${candidate}.`, { candidate });
    sourceLabel = sourceFile;
    sourceText = await fs.readFile(sourceFile, "utf8");
  }

  const preliminary = inspectSource(sourceText, sourceLabel, { id: remote?.id, name: name || remote?.name, description: remote?.description });
  if (!preliminary.parseable) throw new ScratchSkillError("EXTENSION_SYNTAX_INVALID", "Extension JavaScript could not be parsed.", { candidate, warnings: preliminary.warnings });
  // The runtime getInfo ID defines SB3 opcodes. Gallery IDs are lookup keys and
  // can be display names (notably in PenguinMod), so they are only a fallback.
  const id = preliminary.info?.id || remote?.id || preliminary.id;
  const hash = sha256(sourceText);
  const context = contextFor(input);
  const vendorFile = path.join(context.extensions, "vendor", `${slugify(id, "extension")}-${hash.slice(0, 12)}.js`);
  await fs.mkdir(path.dirname(vendorFile), { recursive: true });
  await fs.writeFile(vendorFile, sourceText, "utf8");
  const relativeFile = path.relative(context.root, vendorFile).replaceAll("\\", "/");
  const info = preliminary.info ? { ...preliminary.info, id, name: name || remote?.name || preliminary.info.name, description: remote?.description || preliminary.info.description, sourceFile: relativeFile } : null;
  const record = {
    id,
    name: name || remote?.name || preliminary.name,
    description: remote?.description || preliminary.description,
    source: source || (remote?.source ?? (/^https?:\/\//i.test(candidate) ? "url" : "file")),
    kind: "vendored",
    sourceUrl: remote?.url || (/^https?:\/\//i.test(sourceLabel) ? sourceLabel : null),
    docsUrl: remote?.docsUrl || null,
    sourceHash: hash,
    file: relativeFile,
    info,
    opcodes: info ? info.blocks.map(block => block.opcode) : preliminary.opcodes,
    warnings: preliminary.warnings,
    addedAt: new Date().toISOString()
  };
  const registry = await readExtensionRegistry(input);
  const previous = registry.extensions.find(item => item.id === id);
  registry.extensions = registry.extensions.filter(item => item.id !== id).concat(record);
  await saveRegistry(input, registry);
  await attachToProject(input, record, sourceText);
  if (previous?.file && previous.file !== relativeFile) {
    const oldFile = path.resolve(context.root, previous.file);
    if (isOwnedVendorFile(input, oldFile)) await fs.rm(oldFile, { force: true });
  }
  return record;
};

export const registerExtension = (input, candidate, options = {}) => addExtension(input, candidate, { ...options, source: options.source || "file" });

export const removeExtension = async (input, id) => {
  const registry = await readExtensionRegistry(input);
  const record = registry.extensions.find(item => item.id === id) || (await projectExtensionRecords(input)).find(item => item.id === id);
  if (!record) throw new ScratchSkillError("EXTENSION_NOT_FOUND", `Installed extension was not found: ${id}.`, { id });
  registry.extensions = registry.extensions.filter(item => item.id !== id);
  await saveRegistry(input, registry);
  await detachFromProject(input, id);
  if (record.file) {
    const context = contextFor(input);
    const file = path.resolve(context.root, record.file);
    if (isOwnedVendorFile(input, file)) await fs.rm(file, { force: true });
  }
  return { removed: id, file: record.file || null };
};

export const listExtensions = async (input, { includeAvailable = true } = {}) => {
  const registry = await readExtensionRegistry(input);
  const installed = new Map((await projectExtensionRecords(input)).map(item => [item.id, item]));
  for (const item of registry.extensions) installed.set(item.id, item);
  const available = includeAvailable ? listBuiltinExtensions().filter(item => !installed.has(item.id)).map(item => ({ ...item, installed: false })) : [];
  return {
    installed: [...installed.values()].sort((a, b) => a.id.localeCompare(b.id)).map(item => ({ ...item, installed: true, blockCount: item.info?.blocks?.length || item.opcodes?.length || 0 })),
    available
  };
};

export const searchExtensions = async (input, query, { source = "builtin", fetchImpl, timeoutMs } = {}) => {
  const needle = String(query || "").toLowerCase();
  const local = (await listExtensions(input)).installed.filter(item => !needle || [item.id, item.name, item.description].some(value => String(value || "").toLowerCase().includes(needle)));
  const builtins = listBuiltinExtensions().filter(item => !needle || [item.id, item.name, item.description].some(value => String(value || "").toLowerCase().includes(needle)));
  if (source === "project") return { results: local, errors: [] };
  if (source === "builtin") return { results: builtins.map(item => ({ ...item, installed: local.some(localItem => localItem.id === item.id) })), errors: [] };
  if (source === "ccw") {
    if (!String(query || "").trim()) return { results: [], errors: [{ source, message: "CCW lookup requires an exact extension ID." }] };
    try { return { results: [await lookupCcwExtension(query, { fetchImpl, timeoutMs })], errors: [] }; }
    catch (error) { return { results: [], errors: [{ source, message: error?.message || String(error) }] }; }
  }
  const remoteSources = source === "all" ? listExtensionSources().filter(item => item.kind === "catalog").map(item => item.id) : [source];
  const settled = await Promise.allSettled(remoteSources.map(provider => searchProviderCatalog(provider, query, { fetchImpl, timeoutMs })));
  const results = [...local, ...builtins];
  const errors = [];
  settled.forEach((item, index) => {
    if (item.status === "fulfilled") results.push(...item.value);
    else errors.push({ source: remoteSources[index], message: item.reason?.message || String(item.reason) });
  });
  const unique = new Map();
  for (const item of results) unique.set(`${item.source}:${item.id}`, item);
  return { results: [...unique.values()], errors };
};

export const extensionDocs = async (input, id, opcode = null) => {
  const record = await resolveRegistered(input, id);
  const info = record?.info || builtinInfo(id);
  if (!info) throw new ScratchSkillError("EXTENSION_DOCS_UNAVAILABLE", `No rich getInfo documentation is available for ${id}.`, { id });
  if (!opcode) return info;
  const block = info.blocks.find(item => item.opcode === opcode || item.fullOpcode === opcode);
  if (!block) throw new ScratchSkillError("BLOCK_NOT_FOUND", `Extension ${id} has no block ${opcode}.`, { id, opcode });
  return block;
};

export const extensionBlocks = async (input, id) => (await extensionDocs(input, id)).blocks;
export const extensionSources = () => listExtensionSources();
