import { canonicalProject } from "../project/canonical.js";

const missing = Symbol("missing");
const normalized = value => value === missing ? { $missing: true } : value;
const equal = (left, right) => JSON.stringify(canonicalProject(normalized(left))) === JSON.stringify(canonicalProject(normalized(right)));
const clone = value => value === missing ? missing : structuredClone(value);
const pointerSegment = key => String(key).replaceAll("~", "~0").replaceAll("/", "~1");

const mergeValue = (base, source, external, pointer, conflicts, resolutions) => {
  if (equal(source, external)) return clone(source);
  if (equal(source, base)) return clone(external);
  if (equal(external, base)) return clone(source);

  const plain = value => value !== missing && value !== null && typeof value === "object" && !Array.isArray(value);
  if (plain(base) && plain(source) && plain(external)) {
    const result = {};
    const keys = new Set([...Object.keys(base), ...Object.keys(source), ...Object.keys(external)]);
    for (const key of [...keys].sort()) {
      const merged = mergeValue(
        Object.hasOwn(base, key) ? base[key] : missing,
        Object.hasOwn(source, key) ? source[key] : missing,
        Object.hasOwn(external, key) ? external[key] : missing,
        `${pointer}/${pointerSegment(key)}`,
        conflicts,
        resolutions
      );
      if (merged !== missing) result[key] = merged;
    }
    return result;
  }

  const resolution = resolutions[pointer];
  if (resolution) {
    if (resolution.take === "source") return clone(source);
    if (resolution.take === "external") return clone(external);
    if (Object.hasOwn(resolution, "value")) return structuredClone(resolution.value);
  }
  conflicts.push({
    id: `conflict-${conflicts.length + 1}`,
    path: pointer || "/",
    kind: base === missing ? "add-add" : source === missing || external === missing ? "delete-modify" : "modify-modify",
    base: base === missing ? { $missing: true } : base,
    source: source === missing ? { $missing: true } : source,
    external: external === missing ? { $missing: true } : external,
    resolution: null
  });
  return clone(source);
};

export const mergeProjects = (base, source, external, resolutions = {}) => {
  const conflicts = [];
  const project = mergeValue(base, source, external, "", conflicts, resolutions);
  return { project, conflicts, clean: conflicts.length === 0 };
};
