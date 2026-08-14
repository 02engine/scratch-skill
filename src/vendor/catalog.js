import catalog from "./scratch-blocks.json" with { type: "json" };
import { setGetBlockInfoTool } from "./converter.js";

const blockByOpcode = new Map();
const dynamicOpcodes = new Set();

const visit = value => {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach(visit);
    return;
  }
  if (typeof value.opcode === "string") blockByOpcode.set(value.opcode, value);
  Object.values(value).forEach(visit);
};
visit(catalog);

export const setProjectExtensionInfos = infos => {
  for (const opcode of dynamicOpcodes) blockByOpcode.delete(opcode);
  dynamicOpcodes.clear();
  for (const info of infos || []) {
    for (const block of info?.blocks || []) {
      const entry = {
        opcode: block.fullOpcode,
        blockType: String(block.blockType || "command").toUpperCase(),
        text: block.text || block.opcode,
        arguments: Object.fromEntries(Object.entries(block.arguments || {}).map(([name, spec]) => [name, {
          type: String(spec.type || "string").toUpperCase(),
          ...(spec.menu ? { menu: spec.menu } : {}),
          ...(Object.prototype.hasOwnProperty.call(spec, "defaultValue") ? { defaultValue: spec.defaultValue } : {})
        }])),
        branchCount: block.branchCount || 0,
        extensionId: info.id,
        dslSignature: block.dslSignature,
        example: block.example
      };
      blockByOpcode.set(entry.opcode, entry);
      dynamicOpcodes.add(entry.opcode);
    }
  }
};

const normalizeType = value => String(value || "string").toLowerCase();

export const getBlockInfo = opcode => {
  const entry = blockByOpcode.get(opcode);
  if (!entry) return { opcode, found: false, type: null, blockType: null, fields: {}, inputs: {}, substacks: [], extensionId: null };
  const inputs = {};
  const fields = {};
  for (const [name, arg] of Object.entries(entry.arguments || {})) {
    const canonicalName = ["event_broadcast", "event_broadcastandwait"].includes(opcode) && name === "BROADCAST_OPTION"
      ? "BROADCAST_INPUT"
      : name;
    const spec = { type: normalizeType(arg.type), menu: arg.menu || null, defaultValue: arg.defaultValue };
    if (["variable", "list", "broadcast"].includes(spec.type)) fields[canonicalName] = spec;
    else inputs[canonicalName] = spec;
  }
  const text = String(entry.text || "");
  const substacks = [];
  for (let index = 0; index < Number(entry.branchCount || 0); index += 1) substacks.push(index === 0 ? "SUBSTACK" : `SUBSTACK${index + 1}`);
  if (text.includes("then") || opcode === "control_repeat" || opcode === "control_forever" || opcode === "control_repeat_until" || opcode === "control_while" || opcode === "control_for_each") substacks.push("SUBSTACK");
  if (opcode === "control_if_else") substacks.push("SUBSTACK2");
  return {
    opcode,
    found: true,
    type: normalizeType(entry.blockType),
    blockType: normalizeType(entry.blockType),
    fields,
    inputs,
    substacks: [...new Set(substacks)],
    text,
    extensionId: entry.extensionId || (opcode.includes("_") ? opcode.split("_")[0] : null),
    dslSignature: entry.dslSignature || null,
    example: entry.example || null,
    raw: entry
  };
};

setGetBlockInfoTool(opcode => getBlockInfo(opcode));

export const searchBlocks = query => {
  const needle = String(query || "").toLowerCase();
  return [...blockByOpcode.values()]
    .filter(entry => !needle || entry.opcode.toLowerCase().includes(needle) || String(entry.text || "").toLowerCase().includes(needle))
    .slice(0, 100);
};

export const describeBlock = opcode => getBlockInfo(opcode);
