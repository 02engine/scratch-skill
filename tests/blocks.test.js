import test from "node:test";
import assert from "node:assert/strict";
import { deserializeBlocks, serializeBlocks } from "../src/sb3/blocks.js";
import "../src/vendor/catalog.js";
import { jsToJsonWithComments, jsonToJs } from "../src/vendor/converter.js";

const serialized = {
  hat: { opcode: "event_whenflagclicked", next: "set", parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 25, y: 35 },
  set: { opcode: "data_setvariableto", next: "broadcast", parent: "hat", inputs: { VALUE: [1, [10, "ready"]] }, fields: { VARIABLE: ["state", "var-state"] }, shadow: false, topLevel: false },
  broadcast: { opcode: "event_broadcast", next: "clone", parent: "set", inputs: { BROADCAST_INPUT: [1, [11, "start", "broadcast-start"]] }, fields: {}, shadow: false, topLevel: false },
  clone: { opcode: "control_create_clone_of", next: null, parent: "broadcast", inputs: { CLONE_OPTION: [1, "clone-menu"] }, fields: {}, shadow: false, topLevel: false },
  "clone-menu": { opcode: "control_create_clone_of_menu", next: null, parent: "clone", inputs: {}, fields: { CLONE_OPTION: ["_myself_", null] }, shadow: true, topLevel: false },
  "variable-reporter": [12, "state", "var-state", 300, 40],
  "list-reporter": [13, "items", "list-items", 300, 80]
};

test("serialized block codec preserves Scratch primitives and menus", () => {
  const hydrated = deserializeBlocks(serialized, "fixture");
  const rebuilt = serializeBlocks(hydrated);
  assert.deepEqual(rebuilt, serialized);
});

test("DSL round-trip preserves stable block and symbol IDs", () => {
  const hydrated = deserializeBlocks(serialized, "fixture");
  const reachable = Object.values(hydrated).filter(block => !["variable-reporter", "list-reporter"].includes(block.id));
  const source = jsonToJs(reachable, { includeBlockIds: true, includePosition: true, includeFieldMetadata: true });
  const parsed = jsToJsonWithComments(source, { validate: true, seed: "fixture" });
  const byId = new Map(parsed.blocks.map(block => [block.id, block]));
  assert.equal(byId.get("hat").next, "set");
  assert.equal(byId.get("set").fields.VARIABLE.id, "var-state");
  assert.equal(byId.get("broadcast").opcode, "event_broadcast");
  assert.equal(byId.get("clone").opcode, "control_create_clone_of");
  const cloneMenu = parsed.blocks.find(block => block.opcode === "control_create_clone_of_menu");
  assert.equal(cloneMenu.fields.CLONE_OPTION.value, "_myself_");
});
