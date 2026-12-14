import { isDeepStrictEqual } from "node:util";
import { fail } from "../project/errors.js";
import { stableId } from "../project/util.js";

const check = (ok, message) => { if (!ok) fail("GANDI_SPINE_BATCH", message); };
const readData = (config, key) => {
  const uri = config.rawDataURIs?.[key];
  check(typeof uri === "string" && /^data:[^,]*;base64,/.test(uri), "Expected inline base64 files in rawDataURIs.");
  return Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64").toString("utf8");
};
const dataURL = (mime, data) => "data:" + mime + ";base64," + Buffer.from(data).toString("base64");
function parsePack(str) {
  let config, rig;
  try {
    config = JSON.parse(str);
    rig = JSON.parse(readData(config, config.skel));
  } catch { fail("GANDI_SPINE_BATCH", "Expected an inline Spine JSON rig, not binary skeleton data."); }
  const atlas = readData(config, config.atlas).replace(/\r/g, "").trim();
  const page = atlas.split("\n")[0];
  check(!/\n\s*\n/.test(atlas) && config.rawDataURIs[page]?.startsWith("data:image/png;base64,"), "Expected one embedded PNG per input atlas.");
  check(Array.isArray(rig.skins) && rig.skins[0]?.name === "default", "Expected a default skin first.");
  return { version: config.version, rig, atlas, page, png: config.rawDataURIs[page] };
}

// One shared rig, two texture pages. Only the first skin is selected by default.
export function combinePacks(entries, secondarySkin) {
  check(entries.length === 2, "Expected two configuration entries.");
  const [a, b] = entries.map(parsePack);
  check(a.version === b.version && /^4\.2/.test(a.version) && a.rig.skeleton?.spine === b.rig.skeleton?.spine,
    "Expected matching Spine 4.2 versions.");
  const core = ({ skeleton, skins, ...rest }) => rest;
  check(a.rig.bones?.length && isDeepStrictEqual(core(a.rig), core(b.rig)), "Bones, slots, constraints, events and animations must match.");
  check(!Object.values(a.rig.animations || {}).some(v => v.deform || v.attachments), "Skin-specific deform timelines require a manual merge.");
  check(a.rig.skins.length === 1 && secondarySkin && !b.rig.skins.some(s => s.name === secondarySkin), "Ambiguous skin names or multiple primary skins.");
  check(!b.rig.skins.some(s => Object.values(s.attachments || {}).some(slot => Object.values(slot).some(x => x.skin || x.parent || x.sequence))),
    "Linked meshes and sequences require an explicit skin mapping.");
  const regions = new Set();
  const first = a.atlas.split("\n").map((line, i) => {
    if (!i) return "primary.png";
    if (/^\s|:/.test(line)) return line;
    regions.add(line);
    return "primary_" + line;
  }).join("\n");
  const second = b.atlas.replace(/^[^\n]+/, "secondary.png");
  for (const line of second.split("\n")) check(!line.startsWith("primary_") || !regions.has(line.slice(8)), "Atlas region names collide.");
  for (const slot of Object.values(a.rig.skins[0].attachments || {})) for (const [key, part] of Object.entries(slot)) {
    if (["boundingbox", "path", "point", "clipping"].includes(part.type)) continue;
    const region = part.path || part.name || key;
    check(!part.parent && !part.sequence && regions.has(region), "Unsupported primary attachment or missing atlas region: " + key);
    part.path = "primary_" + region;
  }
  b.rig.skins[0].name = secondarySkin;
  b.rig.skins.unshift(a.rig.skins[0]);
  return JSON.stringify({ skel: "shared.json", atlas: "shared.atlas", version: a.version, rawDataURIs: {
    "shared.json": dataURL("application/json", JSON.stringify(b.rig)),
    "shared.atlas": dataURL("text/plain", first + "\n\n" + second + "\n"),
    "primary.png": a.png, "secondary.png": b.png
  } });
}

const entriesOf = t => Object.entries(t.blocks);
const input = (b, k) => b?.inputs?.[k]?.[1];
const value = (b, k) => input(b, k)?.[1];
const variable = (b, k) => input(b, k)?.[0] === 12 ? input(b, k)[2] : null;
const field = b => b?.fields?.VARIABLE?.[1];
function chain(blocks, id) {
  const out = [], seen = new Set();
  while (id && blocks[id] && !seen.has(id)) {
    seen.add(id);
    out.push([id, blocks[id]]);
    id = blocks[id].next;
  }
  return out;
}

function findLoaders(project, stage) {
  const found = [];
  for (const target of project.targets) for (const [id, hat] of entriesOf(target)) {
    if (hat.opcode !== "control_start_as_clone") continue;
    const blocks = target.blocks;
    const body = chain(blocks, hat.next);
    const pos = body.findIndex(([, b]) => blocks[input(b, "VALUE")]?.opcode === "spinePro_loadSkeleton");
    if (pos < 1 || !body.slice(0, pos).some(([, b]) => b.opcode === "control_wait_until")) continue;
    const load = blocks[input(body[pos][1], "VALUE")];
    const item = blocks[input(load, "CONFIG")];
    const list = stage.lists?.[item?.fields?.LIST?.[1]];
    if (item?.opcode === "data_itemoflist" && list?.[1].length > 1) found.push({ target, id, hat, body, item, list, pos });
  }
  return found;
}

export function adaptBatch(project, plan, warnings) {
  const stage = project.targets.find(t => t.isStage);
  const loaders = findLoaders(project, stage);
  const sites = loaders.map(({ target, list, id }) => ({ target: target.name, configList: list[0], entries: list[1].length, hat: id }));
  if (!plan) {
    if (sites.length) warnings.push({ code: "GANDI_SPINE_SERIAL_LOAD", sites });
    return { requiresPlan: !!sites.length, sites };
  }
  const keys = ["target", "after", "skinList", "secondarySkin"];
  check(keys.every(k => typeof plan[k] === "string" && plan[k].trim()) && Object.keys(plan).every(k => keys.includes(k)),
    "spineBatch needs target, after, skinList and secondarySkin.");
  check(loaders.length === 1 && sites[0].target === plan.target, "Expected exactly one serial clone loader in the selected sprite.");
  const { target, id, hat, body, item, list, pos } = loaders[0];
  const blocks = target.blocks;
  const skins = Object.values(stage.lists).find(([name]) => name === plan.skinList)?.[1];
  check(skins?.[0] === "default" && !skins.includes(plan.secondarySkin), "Expected a distinct secondary skin list starting with default.");
  const listId = item.fields.LIST[1];
  check(project.targets.flatMap(t => Object.values(t.blocks)).filter(b => b.fields?.LIST?.[1] === listId).length === 1,
    "The configuration list is shared with other scripts.");
  const [hide, init, wait, select, branch, assign] = body.map(([, b]) => b);
  check(pos === 5 && [hide, init, wait, select, branch, assign].map(b => b.opcode).join() ===
    "looks_hide,data_setvariableto,control_wait_until,data_setvariableto,control_if,data_setvariableto", "Unrecognized clone loader. No scripts were rewritten.");
  const eq = blocks[input(wait, "CONDITION")], sub = blocks[input(eq, "OPERAND2")];
  const index = variable(sub, "NUM1"), ready = variable(eq, "OPERAND1");
  const selectTest = blocks[input(branch, "CONDITION")], first = blocks[input(branch, "SUBSTACK")];
  check(eq?.opcode === "operator_equals" && sub?.opcode === "operator_subtract" && String(value(sub, "NUM2")) === "1" &&
    target.variables[index] && stage.variables[ready] && body.at(-1)[1].opcode === "data_changevariableby" && field(body.at(-1)[1]) === ready,
    "Expected a ready counter gated by clone index minus one.");
  check(selectTest?.opcode === "operator_equals" && variable(selectTest, "OPERAND1") === index && String(value(selectTest, "OPERAND2")) === "1" &&
    first?.opcode === "data_setvariableto" && !first.next && field(select) === field(first) && field(select) === variable(item, "INDEX") &&
    String(value(select, "VALUE")) === "2" && String(value(first, "VALUE")) === "1", "Expected clone one to use the primary configuration.");
  const broadcasts = entriesOf(stage).filter(([, b]) => b.opcode === "event_broadcastandwait" && value(b, "BROADCAST_INPUT") === plan.after);
  const setup = entriesOf(target).filter(([, b]) => b.opcode === "event_whenbroadcastreceived" && b.fields.BROADCAST_OPTION[0] === plan.after);
  check(broadcasts.length === 1 && setup.length === 1, "Expected one matching stage broadcast-and-wait and sprite setup handler.");
  const setupBody = chain(blocks, setup[0][1].next);
  const reset = setupBody.at(-1)?.[1];
  check(reset?.opcode === "data_setvariableto" && field(reset) === index && String(value(reset, "VALUE")) === "0" &&
    setupBody.some(([, b]) => b.opcode === "control_repeat" && chain(blocks, input(b, "SUBSTACK")).some(([, c]) => c.opcode === "control_create_clone_of")),
    "Expected a clone creation loop followed by original index zero.");
  const name = "Gandi: load shared rig";
  const newId = key => stableId("gandi.batch", target.name, key);
  const msg = newId("message"), send = newId("send"), guard = newId("guard"), condition = newId("condition");
  check(!Object.values(stage.broadcasts).includes(name) && !stage.broadcasts[msg] && !stage.blocks[send] && !blocks[guard] && !blocks[condition], "Batch ID already in use.");
  const packed = combinePacks(list[1], plan.secondarySkin);
  list[1] = [packed];
  skins[0] = plan.secondarySkin;
  const [sender, event] = broadcasts[0];
  const make = (opcode, parent, inputs, next = null) => ({ opcode, parent, inputs, next, fields: {}, shadow: false, topLevel: false });
  stage.broadcasts[msg] = name;
  stage.blocks[send] = make("event_broadcastandwait", sender, { BROADCAST_INPUT: [1, [11, name, msg]] }, event.next);
  if (event.next) stage.blocks[event.next].parent = send;
  event.next = send;
  // Clones keep their own state. The original sprite's index is zero after setup.
  hat.opcode = "event_whenbroadcastreceived";
  hat.fields = { BROADCAST_OPTION: [name, msg] };
  blocks[guard] = make("control_if", id, { CONDITION: [2, condition], SUBSTACK: [2, hat.next] });
  blocks[condition] = make("operator_gt", guard, { OPERAND1: [3, input(sub, "NUM1"), [10, ""]], OPERAND2: [1, [10, "0"]] });
  hide.parent = guard;
  hat.next = guard;
  init.next = body[3][0];
  select.parent = body[1][0];
  select.inputs.VALUE = first.inputs.VALUE;
  select.next = body[5][0];
  assign.parent = body[3][0];
  const removed = [body[2][0], input(wait, "CONDITION"), input(eq, "OPERAND2"), body[4][0], input(branch, "CONDITION"), input(branch, "SUBSTACK")];
  check(!Object.values(target.comments || {}).some(c => removed.includes(c.blockId)), "Move comments off the replaced gate before conversion.");
  for (const key of removed) delete blocks[key];
  return { requiresPlan: false, sites, merged: true, pages: 2, broadcast: name };
}
