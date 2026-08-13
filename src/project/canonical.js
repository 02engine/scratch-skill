import { sha256 } from "./util.js";

const sortObject = value => {
  if (Array.isArray(value)) return value.map(sortObject);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortObject(value[key])]));
};

const removeVolatile = project => {
  const value = structuredClone(project);
  if (value.meta) {
    delete value.meta.agent;
    delete value.meta.vm;
  }
  for (const target of value.targets || []) {
    delete target.id;
    for (const block of Object.values(target.blocks || {})) {
      if (!block || Array.isArray(block)) continue;
      if (block.topLevel) {
        delete block.x;
        delete block.y;
      }
    }
    const normalizedComments = {};
    for (const comment of Object.values(target.comments || {})) {
      if (!comment || typeof comment !== "object") continue;
      const key = `${comment.blockId || "detached"}:${comment.text || ""}`;
      normalizedComments[key] = {
        blockId: comment.blockId || null,
        text: comment.text || "",
        text: comment.text || ""
      };
    }
    target.comments = normalizedComments;
  }
  const normalizePrimitive = value => {
    if (!Array.isArray(value)) return value;
    if (value[0] === 4 && Number.isFinite(Number(value[1]))) return [10, String(value[1]), ...value.slice(2)];
    return value;
  };
  for (const target of value.targets || []) {
    for (const block of Object.values(target.blocks || {})) {
      if (!block || Array.isArray(block)) continue;
      for (const input of Object.values(block.inputs || {})) {
        if (!Array.isArray(input)) continue;
        for (let index = 1; index < input.length; index += 1) input[index] = normalizePrimitive(input[index]);
      }
    }
  }
  return value;
};

// Scratch block ids are editor-local references.  A source round-trip may
// legitimately allocate different ids for nested inputs and shadows, so
// compare the block graph after assigning deterministic traversal ids.
const normalizeBlockGraphIds = project => {
  const value = structuredClone(project);
  for (const target of value.targets || []) {
    const blocks = target.blocks || {};
    const ids = Object.keys(blocks);
    const order = [];
    const seen = new Set();
    const visit = id => {
      if (!id || seen.has(id) || !blocks[id]) return;
      seen.add(id);
      order.push(id);
      const block = blocks[id];
      if (block && !Array.isArray(block)) {
        visit(block.next);
        for (const input of Object.values(block.inputs || {})) {
          if (!Array.isArray(input)) continue;
          visit(input[1]);
          visit(input[2]);
        }
      }
    };
    ids.filter(id => !Array.isArray(blocks[id]) && blocks[id].topLevel)
      .sort((a, b) => ((blocks[a].y || 0) - (blocks[b].y || 0)) || ((blocks[a].x || 0) - (blocks[b].x || 0)) || a.localeCompare(b))
      .forEach(visit);
    ids.sort().forEach(id => visit(id));
    const remap = new Map(order.map((id, index) => [id, `b${index}`]));
    const mapRef = ref => remap.get(ref) || ref;
    const isEmptyTextShadow = ref => {
      const candidate = Array.isArray(ref) ? ref : blocks[ref];
      if (!Array.isArray(candidate)) return false;
      return candidate[0] === 10 && String(candidate[1] ?? '') === '';
    };
    const normalized = {};
    for (const id of order) {
      const block = blocks[id];
      if (Array.isArray(block)) {
        normalized[mapRef(id)] = block;
        continue;
      }
      const next = { ...block, id: mapRef(id), parent: block.parent ? mapRef(block.parent) : null, next: block.next ? mapRef(block.next) : null };
      next.inputs = Object.fromEntries(Object.entries(block.inputs || {}).map(([name, input]) => {
        if (!Array.isArray(input)) return [name, input];
        if (input[0] === 3 && input[1] && input[2] && isEmptyTextShadow(input[2])) {
          return [name, [2, mapRef(input[1])]];
        }
        return [name, input.map((part, index) => index === 1 || index === 2 ? mapRef(part) : part)];
      }));
      normalized[next.id] = next;
    }
    target.blocks = normalized;
  }
  return value;
};

export const canonicalProject = (project, { semantic = false } = {}) => {
  const normalized = semantic ? normalizeBlockGraphIds(removeVolatile(project)) : project;
  return sortObject(normalized);
};
export const projectHash = (project, options) => sha256(JSON.stringify(canonicalProject(project, options)));

const walkDiff = (left, right, pointer, changes) => {
  if (Object.is(left, right)) return;
  if (Array.isArray(left) && Array.isArray(right)) {
    const length = Math.max(left.length, right.length);
    for (let index = 0; index < length; index += 1) walkDiff(left[index], right[index], `${pointer}/${index}`, changes);
    return;
  }
  if (left && right && typeof left === "object" && typeof right === "object" && !Array.isArray(left) && !Array.isArray(right)) {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const key of [...keys].sort()) walkDiff(left[key], right[key], `${pointer}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`, changes);
    return;
  }
  changes.push({ path: pointer || "/", before: left, after: right });
};

export const diffProjects = (left, right, options = {}) => {
  const changes = [];
  walkDiff(canonicalProject(left, options), canonicalProject(right, options), "", changes);
  const categories = {};
  for (const change of changes) {
    const match = String(change.path || '').match(/\/targets\/\d+\/(blocks|variables|lists|broadcasts|comments|costumes|sounds)(?:\/([^/]+))?/);
    const category = match ? `${match[1]}${match[2] ? `.${match[2]}` : ''}` : 'project';
    categories[category] = (categories[category] || 0) + 1;
  }
  return { equal: changes.length === 0, changes, count: changes.length, categories };
};
