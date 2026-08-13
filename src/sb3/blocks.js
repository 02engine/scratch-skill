import { stableId } from "../project/util.js";

const primitiveInfo = {
  math_number: [4, "NUM"],
  math_positive_number: [5, "NUM"],
  math_whole_number: [6, "NUM"],
  math_integer: [7, "NUM"],
  math_angle: [8, "NUM"],
  colour_picker: [9, "COLOUR"],
  text: [10, "TEXT"],
  event_broadcast_menu: [11, "BROADCAST_OPTION"],
  data_variable: [12, "VARIABLE"],
  data_listcontents: [13, "LIST"]
};

const variableTypeForField = name => name === "BROADCAST_OPTION" ? "broadcast_msg" : name === "LIST" ? "list" : "";

const hydrateField = (name, value) => {
  const field = { name, value: value?.[0] };
  if (Array.isArray(value) && value.length > 1) field.id = value[1];
  if (["BROADCAST_OPTION", "VARIABLE", "LIST"].includes(name)) field.variableType = variableTypeForField(name);
  return field;
};

export const deserializeBlocks = (serialized, seed = "target") => {
  const source = structuredClone(serialized || {});
  const blocks = {};
  const usedIds = new Set(Object.keys(source));
  const primitiveId = (parent, input, role, value) => {
    const base = stableId(seed, parent || "top", input || "primitive", role, JSON.stringify(value));
    let id = base;
    let suffix = 2;
    while (usedIds.has(id) || blocks[id]) id = `${base}_${suffix++}`;
    usedIds.add(id);
    return id;
  };

  const addPrimitive = (desc, parent, inputName, role, forcedId = null) => {
    if (!Array.isArray(desc) || !primitiveInfoByTag.has(desc[0])) return typeof desc === "string" ? desc : null;
    const [opcode, fieldName] = primitiveInfoByTag.get(desc[0]);
    const id = forcedId || primitiveId(parent, inputName, role, desc);
    const field = { name: fieldName, value: desc[1] };
    if ([11, 12, 13].includes(desc[0])) field.id = desc[2];
    if (desc[0] === 11) field.variableType = "broadcast_msg";
    if (desc[0] === 12) field.variableType = "";
    if (desc[0] === 13) field.variableType = "list";
    blocks[id] = {
      id,
      opcode,
      inputs: {},
      fields: { [fieldName]: field },
      next: null,
      parent,
      shadow: role === "shadow",
      topLevel: desc.length > 3,
      x: desc.length > 3 ? Number(desc[3]) || 0 : undefined,
      y: desc.length > 4 ? Number(desc[4]) || 0 : undefined
    };
    return id;
  };

  const resolveInput = (value, parent, inputName, role) => Array.isArray(value)
    ? addPrimitive(value, parent, inputName, role)
    : value;

  for (const [id, raw] of Object.entries(source)) {
    if (Array.isArray(raw)) {
      addPrimitive(raw, null, null, "block", id);
      continue;
    }
    const block = {
      id,
      opcode: raw.opcode,
      inputs: {},
      fields: Object.fromEntries(Object.entries(raw.fields || {}).map(([name, value]) => [name, hydrateField(name, value)])),
      next: raw.next ?? null,
      parent: raw.parent ?? null,
      shadow: raw.shadow === true,
      topLevel: raw.topLevel === true,
      hidden: raw.hidden === true,
      locked: raw.locked === true,
      collapsed: raw.collapsed === true
    };
    if (raw.topLevel) {
      block.x = Number(raw.x) || 0;
      block.y = Number(raw.y) || 0;
    }
    if (raw.mutation !== undefined) block.mutation = structuredClone(raw.mutation);
    if (raw.comment !== undefined) block.comment = raw.comment;
    blocks[id] = block;
  }

  for (const [id, raw] of Object.entries(source)) {
    if (!raw || Array.isArray(raw) || !blocks[id]) continue;
    for (const [inputName, input] of Object.entries(raw.inputs || {})) {
      if (!Array.isArray(input)) continue;
      if (input[0] === 1) {
        const child = resolveInput(input[1], id, inputName, "shadow");
        blocks[id].inputs[inputName] = { name: inputName, block: child, shadow: child };
      } else if (input[0] === 2) {
        const child = resolveInput(input[1], id, inputName, "block");
        blocks[id].inputs[inputName] = { name: inputName, block: child, shadow: null };
      } else if (input[0] === 3) {
        blocks[id].inputs[inputName] = {
          name: inputName,
          block: resolveInput(input[1], id, inputName, "block"),
          shadow: resolveInput(input[2], id, inputName, "shadow")
        };
      }
    }
  }
  return blocks;
};

const primitiveInfoByTag = new Map(Object.entries(primitiveInfo).map(([opcode, [tag, field]]) => [tag, [opcode, field]]));

const serializePrimitive = block => {
  const info = primitiveInfo[block.opcode];
  if (!info) return null;
  const [tag, fieldName] = info;
  const field = block.fields?.[fieldName] || {};
  const result = [tag, field.value ?? ""];
  if ([11, 12, 13].includes(tag)) result.push(field.id || "");
  if ([12, 13].includes(tag) && block.topLevel) result.push(Math.round(block.x || 0), Math.round(block.y || 0));
  return result;
};

export const serializeBlocks = hydrated => {
  const blocks = structuredClone(hydrated || {});
  const output = {};
  for (const [id, block] of Object.entries(blocks)) {
    const primitive = serializePrimitive(block);
    if (primitive) {
      output[id] = primitive;
      continue;
    }
    const serialized = {
      opcode: block.opcode,
      next: block.next ?? null,
      parent: block.parent ?? null,
      inputs: {},
      fields: {},
      shadow: block.shadow === true,
      topLevel: block.topLevel === true
    };
    if (block.topLevel) {
      serialized.x = Math.round(block.x || 0);
      serialized.y = Math.round(block.y || 0);
    }
    for (const [name, field] of Object.entries(block.fields || {})) {
      serialized.fields[name] = [field.value ?? ""];
      if (Object.prototype.hasOwnProperty.call(field, "id")) serialized.fields[name].push(field.id ?? null);
    }
    for (const [name, input] of Object.entries(block.inputs || {})) {
      if (input.block === input.shadow) serialized.inputs[name] = [1, input.block];
      else if (input.shadow == null) serialized.inputs[name] = [2, input.block];
      else serialized.inputs[name] = [3, input.block, input.shadow];
    }
    if (block.mutation !== undefined) serialized.mutation = structuredClone(block.mutation);
    if (block.comment !== undefined) serialized.comment = block.comment;
    if (block.hidden) serialized.hidden = true;
    if (block.locked) serialized.locked = true;
    if (block.collapsed) serialized.collapsed = true;
    output[id] = serialized;
  }

  for (const block of Object.values(output)) {
    if (!block || Array.isArray(block)) continue;
    for (const input of Object.values(block.inputs || {})) {
      for (let index = 1; index < input.length; index += 1) {
        const childId = input[index];
        const child = output[childId];
        if (Array.isArray(child)) {
          input[index] = child;
          delete output[childId];
        }
      }
    }
  }
  for (const [id, block] of Object.entries(output)) {
    if (Array.isArray(block) && ![12, 13].includes(block[0])) delete output[id];
  }
  return output;
};

export const extensionIdsFromBlocks = blocks => {
  const core = new Set(["argument", "colour", "control", "data", "event", "looks", "math", "motion", "operator", "procedures", "sensing", "sound"]);
  const result = new Set();
  for (const block of Object.values(blocks || {})) {
    const opcode = Array.isArray(block) ? "" : String(block?.opcode || "");
    const prefix = opcode.includes("_") ? opcode.slice(0, opcode.indexOf("_")) : "";
    if (prefix && !core.has(prefix)) result.add(prefix.replace(/[^\w-]/g, "-"));
  }
  return [...result].sort();
};
