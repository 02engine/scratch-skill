import { fail } from "../project/errors.js";

const yes = value => [true, "true", 1, "1"].includes(value);
const reporter = block => block.opcode === "procedures_call_with_return" || yes(block.mutation.isreporter) || yes(block.mutation.return);

function argumentsOf(value, context) {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = null; }
  }
  if (!Array.isArray(value) || !value.every(id => typeof id === "string" && id) || new Set(value).size !== value.length) {
    fail("GANDI_ARGUMENT_IDS", "Expected a JSON array of distinct procedure argument IDs.", context);
  }
  return value;
}

// Gandi indexes local definitions by owner and global definitions across the project.
// Collect prototypes first: a caller can appear before the sprite defining a global.
export function adaptProcedures(targets) {
  const globals = new Map();
  const locals = new Map();
  const calls = [];
  const stats = { definitions: 0, calls: 0, globals: 0, reporters: 0 };
  for (const target of targets) {
    const local = new Map();
    locals.set(target, local);
    for (const [id, block] of Object.entries(target.blocks)) {
      if (block.opcode === "procedures_return") {
        if (block.inputs.VALUE) {
          if (block.inputs.RETURN) fail("GANDI_RETURN_INPUT", "Return has both VALUE and RETURN.", { target: target.name, id });
          block.inputs.RETURN = block.inputs.VALUE;
          delete block.inputs.VALUE;
        }
        continue;
      }
      if (!["procedures_prototype", "procedures_call", "procedures_call_with_return"].includes(block.opcode)) continue;
      const m = block.mutation;
      const name = m?.proccode;
      const context = { target: target.name, id, proccode: name };
      if (!name) fail("GANDI_PROCEDURE", "Missing procedure signature.", context);
      m.tagName = "mutation";
      m.children ??= [];
      if (block.opcode !== "procedures_prototype") {
        calls.push({ target, block, context });
        continue;
      }
      const scope = yes(m.isglobal) ? globals : local;
      if (scope.has(name)) fail("GANDI_AMBIGUOUS_PROCEDURE", "Duplicate procedure in the same scope.", context);
      const ids = argumentsOf(m.argumentids ?? [], context);
      if (ids.length !== Object.keys(block.inputs).length || !ids.every(k => Object.hasOwn(block.inputs, k))) {
        fail("GANDI_ARGUMENT_IDS", "Prototype inputs do not match argumentids.", context);
      }
      Object.assign(m, { type: "procedures_prototype", targetid: "null", isglobal: String(scope === globals),
        isreporter: String(reporter(block)), warp: String(yes(m.warp)), argumentids: JSON.stringify(ids) });
      delete m.return;
      scope.set(name, { m, ids });
      stats.definitions++;
    }
  }
  for (const call of calls) {
    const { target, block, context } = call;
    const m = block.mutation;
    const local = locals.get(target).get(m.proccode);
    const global = globals.get(m.proccode);
    // Never silently redirect a dangling local call into a different sprite.
    const def = yes(m.isglobal) ? global : local || (m.isglobal == null ? global : null);
    if (!def) fail("GANDI_MISSING_PROCEDURE", "No matching definition in the requested scope.", context);
    if (reporter(block)) def.m.isreporter = "true";
    call.definition = def;
  }
  for (const { block, definition: { m: proto, ids }, context } of calls) {
    const m = block.mutation;
    const old = argumentsOf(m.argumentids ?? ids, context);
    if (ids.length !== old.length || Object.keys(block.inputs).some(k => !old.includes(k))) {
      fail("GANDI_ARGUMENT_IDS", "Cannot safely match call arguments to prototype sockets.", context);
    }
    // Preserve identity when the same named sockets were serialized in a different order.
    // A new set of editor-local IDs can be matched by the declared order, never object order.
    if (!ids.every(k => old.includes(k))) {
      if (old.some((k, i) => ids.includes(k) && ids[i] !== k)) fail("GANDI_ARGUMENT_IDS", "Ambiguous partial socket remap.", context);
      block.inputs = Object.fromEntries(old.flatMap((k, i) => Object.hasOwn(block.inputs, k) ? [[ids[i], block.inputs[k]]] : []));
    }
    for (const key of ["argumentids", "warp", "isglobal", "isreporter", "targetid"]) m[key] = proto[key];
    delete m.return;
    block.opcode = yes(proto.isreporter) ? "procedures_call_with_return" : "procedures_call";
    stats.calls++;
  }
  stats.globals = globals.size;
  for (const scope of [globals, ...locals.values()]) for (const { m } of scope.values()) if (yes(m.isreporter)) stats.reporters++;
  return stats;
}
