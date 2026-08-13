import fs from "node:fs/promises";
import path from "node:path";
import * as acorn from "acorn";
import { sha256, ensureInside, pathExists, readJson, writeJson } from "../project/util.js";
import { ScratchSkillError } from "../project/errors.js";

const registryFile = root => path.join(root, "extensions", "registry.json");
const stringValue = (source, key) => {
  const match = source.match(new RegExp(`\\b${key}\\s*:\\s*[\\\"']([^\\\"']+)[\\\"']`));
  return match?.[1] || null;
};

const sourceInfo = (source, file) => {
  const id = stringValue(source, "id") || path.basename(file, path.extname(file));
  const name = stringValue(source, "name") || id;
  const opcodes = [...source.matchAll(/\bopcode\s*:\s*[\"']([^\"']+)[\"']/g)].map(match => match[1]);
  const urls = [...source.matchAll(/https?:\/\/[^\"'\s)]+/g)].map(match => match[0]);
  let parseable = true;
  try { acorn.parse(source, { ecmaVersion: "latest", sourceType: "script" }); } catch { parseable = false; }
  return { id, name, file, opcodes: [...new Set(opcodes)].sort(), urls: [...new Set(urls)].sort(), parseable, sourceHash: sha256(source) };
};

export const inspectExtension = async (root, candidate) => {
  const file = ensureInside(root, candidate, "extension file");
  if (!await pathExists(file)) throw new ScratchSkillError("EXTENSION_NOT_FOUND", `Extension file does not exist: ${candidate}`);
  const source = await fs.readFile(file, "utf8");
  const relative = path.relative(root, file).replaceAll("\\", "/");
  const result = sourceInfo(source, relative);
  result.warnings = [];
  if (!result.parseable) result.warnings.push("JavaScript could not be parsed as a regular script; preserve it as opaque source.");
  if (result.urls.length) result.warnings.push("Extension references remote URLs; offline builds should vendor those resources.");
  return result;
};

export const registerExtension = async (root, candidate) => {
  const info = await inspectExtension(root, candidate);
  const file = registryFile(root);
  const registry = await pathExists(file) ? await readJson(file) : { format: "scratch-extension-registry/v1", extensions: [] };
  registry.extensions = (registry.extensions || []).filter(item => item.file !== info.file && item.id !== info.id);
  registry.extensions.push({ ...info, registeredAt: new Date().toISOString() });
  registry.extensions.sort((a, b) => a.id.localeCompare(b.id));
  await writeJson(file, registry);
  return info;
};

export const readExtensionRegistry = async root => {
  const file = registryFile(root);
  return await pathExists(file) ? readJson(file) : { format: "scratch-extension-registry/v1", extensions: [] };
};
