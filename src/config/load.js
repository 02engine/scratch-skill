import fs from "node:fs/promises";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import schema from "./project-schema.json" with { type: "json" };
import { CONFIG_FILE, defaultConfig } from "./defaults.js";
import { ensureInside, pathExists, readJson } from "../project/util.js";
import { ScratchSkillError } from "../project/errors.js";

const ajv = new Ajv2020({ allErrors: true, strict: false, useDefaults: true });
const validate = ajv.compile(schema);

export const findProjectConfig = async start => {
  let current = path.resolve(start || process.cwd());
  if ((await fs.stat(current).catch(() => null))?.isFile()) {
    if (path.basename(current) === CONFIG_FILE) return current;
    current = path.dirname(current);
  }
  while (true) {
    const candidate = path.join(current, CONFIG_FILE);
    if (await pathExists(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new ScratchSkillError("PROJECT_NOT_FOUND", `Could not find ${CONFIG_FILE}.`, { start: path.resolve(start || process.cwd()) });
};

export const resolveProjectPaths = (root, config) => {
  const result = {};
  for (const [name, value] of Object.entries(config.paths)) result[name] = ensureInside(root, value, `paths.${name}`);
  result.candidate = ensureInside(root, config.build?.candidate || path.join(config.paths.build, "candidate.sb3"), "build.candidate");
  result.projectMeta = path.join(result.source, "project.json");
  return result;
};

export const loadProject = async input => {
  const configFile = await findProjectConfig(input || process.cwd());
  const root = path.dirname(configFile);
  const config = await readJson(configFile);
  if (!validate(config)) {
    throw new ScratchSkillError("INVALID_PROJECT_CONFIG", "scratch.project.json does not match the project schema.", { errors: validate.errors });
  }
  return { root, configFile, config, paths: resolveProjectPaths(root, config) };
};

export const createDefaultProjectConfig = (name, id) => defaultConfig(name, id);
