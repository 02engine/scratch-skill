import { fail } from "../project/errors.js";
import { stableId } from "../project/util.js";

// Match by opcode AND socket: e.g. MODE has two incompatible menus.
const menus = {
  loadSkeleton: { CONFIG: ["skeleton_menu", "none"] },
  setSkinSkeleton: { TARGET_NAME: ["sprite_menu", "__this__"] },
  convertBonePos: { MODE: ["bone_convert_menu", "worldToLocal"] },
  setBoneRotation: { SPACE: ["bone_space_menu", "local"] },
  setTransformConstraintField: { FIELD: ["transform_constraint_field_menu", "rotateMix"] },
  setPathConstraintField: { FIELD: ["path_constraint_field_menu", "position"] },
  setAnimationStateReturn: { MODE: ["state_return_mode_menu", "none"] },
  addAnimation: { ACTION: ["animation_action_menu", "set"], LOOP: ["BOOLEAN", "false"] },
  addEmptyAnimation: { ACTION: ["animation_action_menu", "set"] },
  registerAnimationState: { LOOP: ["BOOLEAN", "false"] },
  editSpineConfig: { VERSION: ["VERSION", "4.2webgl"] },
  createSpineConfig: { VERSION: ["VERSION", "4.2webgl"] },
  createDataURLSpineConfig: { VERSION: ["VERSION", "4.2webgl"] }
};

export function adaptSpine(targets) {
  const stats = { queries: 0, loads: 0, menus: 0, typedInputs: 0 };
  for (const { name, blocks } of targets) for (const [id, b] of Object.entries(blocks)) {
    if (!b.opcode?.startsWith("spinePro_") || b.shadow) continue;
    const op = b.opcode.slice("spinePro_".length);
    if (op === "loadSkeleton") stats.loads++;
    if (op === "getSthOf") {
      const key = b.fields?.KEY?.[0] || b.mutation?.key;
      const detached = b.topLevel && b.parent == null && b.next == null;
      if (!key || (!detached && (!b.inputs.DATA || (key === "skeleton.bone" && !b.inputs.ARG_ID)))) {
        fail("GANDI_SPINE_QUERY", "A Spine query needs KEY, DATA and the selected query's arguments.", { target: name, id, key });
      }
      b.fields ??= {};
      if (!b.fields.KEY?.[0]) b.fields.KEY = [key, null];
      b.mutation = { tagName: "mutation", children: b.mutation?.children || [], key };
      stats.queries++;
    }
    for (const [input, socket] of Object.entries(b.inputs)) {
      const tail = socket.at(-1);
      // A connected reporter is the live input. Never remove a referenced block or a nonempty literal.
      if (["BONE", "STATE", "SKELETON", "DATA"].includes(input) && socket[0] === 3 &&
          Array.isArray(tail) && tail[0] === 10 && tail[1] === "") {
        b.inputs[input] = [2, socket[1]];
        stats.typedInputs++;
        continue;
      }
      const spec = menus[op]?.[input];
      if (!spec || socket[0] === 2 || !Array.isArray(tail) || ![4, 10].includes(tail[0])) continue;
      const [menu, fallback] = spec;
      const value = tail[1] === "" ? fallback : String(tail[1]);
      const shadow = stableId("gandi.menu", name, id, input);
      if (Object.hasOwn(blocks, shadow)) fail("GANDI_ID_COLLISION", "Menu shadow ID in use.", { name, id, input });
      blocks[shadow] = { opcode: "spinePro_menu_" + menu, next: null, parent: id, inputs: {}, fields: { [menu]: [value, null] },
        shadow: true, hidden: false, locked: false, topLevel: false };
      socket[socket.length - 1] = shadow;
      stats.menus++;
    }
  }
  return stats;
}
