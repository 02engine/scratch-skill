import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ScratchSkillError } from "./errors.js";

export const sha256 = value => crypto.createHash("sha256").update(value).digest("hex");
export const md5 = value => crypto.createHash("md5").update(value).digest("hex");
export const stableId = (...parts) => `ss_${sha256(parts.join("\u0000")).slice(0, 20)}`;

export const slugify = (value, fallback = "item") => {
  const slug = String(value || "")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return slug || fallback;
};

export const readJson = async file => JSON.parse(await fs.readFile(file, "utf8"));
export const writeJson = async (file, value) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
};

export const pathExists = async file => {
  try { await fs.access(file); return true; } catch { return false; }
};

export const ensureInside = (root, candidate, label = "path") => {
  const rootPath = path.resolve(root);
  const resolved = path.resolve(root, candidate);
  const relative = path.relative(rootPath, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new ScratchSkillError("PATH_OUTSIDE_PROJECT", `${label} resolves outside the project directory.`, { root: rootPath, candidate, resolved });
  }
  return resolved;
};

export const walkFiles = async (root, predicate = () => true) => {
  if (!await pathExists(root)) return [];
  const result = [];
  const visit = async dir => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (entry.isFile() && predicate(full)) result.push(full);
    }
  };
  await visit(root);
  return result;
};

export const hashFiles = async (root, files) => {
  const hash = crypto.createHash("sha256");
  for (const file of [...files].sort()) {
    hash.update(path.relative(root, file).replaceAll("\\", "/"));
    hash.update("\u0000");
    hash.update(await fs.readFile(file));
    hash.update("\u0000");
  }
  return hash.digest("hex");
};

export const atomicWrite = async (file, bytes) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const nonce = `${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString("hex")}`;
  const temp = `${file}.${nonce}.tmp`;
  const backup = `${file}.${nonce}.bak`;
  await fs.writeFile(temp, bytes);
  const exists = await pathExists(file);
  try {
    if (exists) await fs.rename(file, backup);
    await fs.rename(temp, file);
    if (exists) await fs.rm(backup, { force: true });
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {});
    if (exists && await pathExists(backup) && !await pathExists(file)) await fs.rename(backup, file);
    throw error;
  }
};

export const copyDirectory = async (source, destination) => {
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.cp(source, destination, { recursive: true, force: true, errorOnExist: false });
};

export const removeInside = async (root, target) => {
  const safe = ensureInside(root, path.relative(root, target), "remove target");
  if (safe === path.resolve(root)) throw new ScratchSkillError("REFUSE_REMOVE_ROOT", "Refusing to remove the project root.");
  await fs.rm(safe, { recursive: true, force: true });
};
