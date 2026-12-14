import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createStarterArchive } from "../src/project/starter.js";
import { readSb3, writeSb3 } from "../src/sb3/archive.js";
import { adaptProcedures } from "../src/gandi/procedures.js";
import { adaptSpine } from "../src/gandi/spine.js";
import { combinePacks } from "../src/gandi/batch.js";
import { convertGandi, verifyGandi } from "../src/gandi/convert.js";

const cli = fileURLToPath(new URL("../bin/scratch-skill.mjs", import.meta.url));
const invoke = async (cwd, ...args) => {
  const { stdout } = await promisify(execFile)(process.execPath, [cli, ...args, "--json"], { cwd, windowsHide: true });
  return JSON.parse(stdout).result;
};
const temp = async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-gandi-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
};
const literal = value => [1, [10, value]];
const command = (opcode, inputs = {}) => ({ opcode, inputs, fields: {}, next: null, parent: null, topLevel: true, shadow: false, x: 15, y: 20 });

test("standalone conversion keeps source, attachments, settings and refuses overwrites", async t => {
  const dir = await temp(t);
  const { project, zip } = createStarterArchive("Example");
  const stage = project.targets[0];
  stage.comments.options = { blockId: null, text: '{"framerate":60,"width":960} // _twconfig_' };
  stage.lists.pack = ["pack", ["data:image/png;base64,AAAA"]];
  stage.blocks.store = command("localstorage_get", { KEY: literal("checkpoint") });
  project.extensionURLs = { localstorage: "data:text/javascript,throw%20Error()" };
  project.gandi = { configs: { game: 1 }, assets: [{ md5ext: "extra.json", dataFormat: "json" }] };
  const name = stage.costumes[0].md5ext;
  const payload = Buffer.from('{"key":42}');
  const src = path.join(dir, "my game.sb3");
  await writeSb3(src, project, new Map([[name, await zip.file(name).async("nodebuffer")], ["extra.json", payload]]));
  const before = await fs.readFile(src);
  const dry = await invoke(dir, "gandi", "convert", src, "--dry-run");
  assert.equal(dry.ready, true);
  assert.deepEqual(await fs.readdir(dir), ["my game.sb3"]);
  const result = await invoke(dir, "gandi", "convert", src);
  assert.equal(result.file, path.join(dir, "my game-Gandi.sb3"));
  assert.equal(result.filesChecked, 2);
  assert.equal((await invoke(dir, "gandi", "verify", result.file)).sha256, result.sha256);
  const archive = await readSb3(result.file);
  const out = archive.project;
  assert.deepEqual(out.targets[0].comments, stage.comments);
  assert.deepEqual(out.targets[0].lists, stage.lists);
  assert.deepEqual(out.gandi.configs, project.gandi.configs);
  assert.deepEqual(await archive.zip.file("extra.json").async("nodebuffer"), payload);
  assert.match(out.extensionURLs.localstorage, /0c3227a1b1135fd263ef5fe8aee4b4c6.js$/);
  assert.equal(out.gandi.wildExtensions.localstorage.url, out.extensionURLs.localstorage);
  delete out.gandi.wildExtensions.localstorage;
  assert.throws(() => verifyGandi(archive), { code: "GANDI_REGISTRATION" });
  await assert.rejects(invoke(dir, "gandi", "convert", src), e => JSON.parse(e.stderr).error.code === "GANDI_OUTPUT_EXISTS");
  await assert.rejects(invoke(dir, "gandi", "convert", src, "--output", src), e => JSON.parse(e.stderr).error.code === "GANDI_OUTPUT");
  assert.deepEqual(await fs.readFile(src), before);
});

test("source conversion leaves the primary release and sync baseline alone", async t => {
  const dir = await temp(t);
  await invoke(dir, "init", dir, "--name", "Demo");
  const status = await invoke(dir, "status");
  const before = await fs.readFile(path.join(dir, ".scratch-sync", "state.json"));
  const result = await invoke(dir, "gandi", "convert", "--project", dir);
  assert.ok(result.ready);
  assert.equal(result.runtimeTested, false);
  assert.deepEqual(await invoke(dir, "status"), status);
  assert.deepEqual(await fs.readFile(path.join(dir, ".scratch-sync", "state.json")), before);
  await assert.rejects(fs.access(path.resolve(dir, status.outputSb3)), { code: "ENOENT" });
});

test("an unregistered custom opcode blocks output until mapped; builtins stay builtin", () => {
  const { project } = createStarterArchive("Custom");
  project.extensions = ["pen"];
  project.targets[0].blocks.camera = command("sampleCamera_move");
  const first = convertGandi(project);
  assert.equal(first.report.ready, false);
  assert.deepEqual(first.report.extensions.missing, [{ id: "sampleCamera", count: 1, opcodes: ["sampleCamera_move"] }]);
  assert.equal(project.gandi, undefined);
  const url = "https://example.org/camera.js";
  const result = convertGandi(project, { extensions: { sampleCamera: url } });
  assert.equal(result.report.ready, true);
  assert.deepEqual(result.project.extensionURLs, { sampleCamera: url });
  assert.deepEqual(result.project.gandi.wildExtensions, { sampleCamera: { id: "sampleCamera", url } });
  assert.equal(result.project.targets[0].blocks.camera.opcode, "sampleCamera_move");
  assert.throws(() => convertGandi(project, { extensions: { sampleCamera: "file:///no.js" } }), { code: "GANDI_MAPPING" });
});

test("resolve global reporters and a same-name local command by scope and declared socket order", () => {
  const proc = (prototype, global, ids) => ({ opcode: prototype ? "procedures_prototype" : "procedures_call",
    mutation: { proccode: "mix %s %b", isglobal: String(global), argumentids: JSON.stringify(ids), warp: global },
    inputs: { [ids[1]]: [2, "bool"], [ids[0]]: literal("parameter") } });
  const caller = { name: "Actor", blocks: { global: proc(false, true, ["old1", "old2"]), local: proc(false, false, ["x", "y"]), proto: proc(true, false, ["x", "y"]) } };
  const owner = { name: "Stage", blocks: { proto: proc(true, true, ["a", "b"]), ret: command("procedures_return", { VALUE: literal("ok") }) } };
  caller.blocks.global.mutation.return = "1";
  const stats = adaptProcedures([caller, owner]);
  assert.deepEqual(stats, { definitions: 2, globals: 1, reporters: 1, calls: 2 });
  assert.deepEqual(caller.blocks.global.inputs, { a: literal("parameter"), b: [2, "bool"] });
  assert.equal(caller.blocks.global.opcode, "procedures_call_with_return");
  assert.equal(caller.blocks.global.mutation.warp, "true");
  assert.equal(caller.blocks.local.opcode, "procedures_call");
  assert.deepEqual(owner.blocks.ret.inputs, { RETURN: literal("ok") });
  delete caller.blocks.proto;
  assert.throws(() => adaptProcedures([caller, owner]), { code: "GANDI_MISSING_PROCEDURE" });
});

test("SpinePro preserves a connected reporter and corrects dynamic queries and menu shadows", () => {
  const query = command("spinePro_getSthOf", { DATA: [3, [12, "rig", "v"], [10, ""]], ARG_ID: literal("hand") });
  query.fields.KEY = ["skeleton.bone"];
  const loop = command("spinePro_addAnimation", { LOOP: [3, "live", [10, "false"]], ACTION: literal("set") });
  const actor = { name: "Actor", blocks: { query, loop } };
  adaptSpine([actor]);
  assert.equal(query.mutation.key, "skeleton.bone");
  assert.deepEqual(query.inputs.DATA, [2, [12, "rig", "v"]]);
  assert.equal(loop.inputs.LOOP[1], "live");
  const menu = actor.blocks[loop.inputs.LOOP[2]];
  assert.equal(menu.parent, "loop");
  assert.equal(menu.fields.BOOLEAN[0], "false");
  const once = structuredClone(actor);
  adaptSpine([actor]);
  assert.deepEqual(actor, once);
  query.topLevel = false;
  delete query.inputs.ARG_ID;
  assert.throws(() => adaptSpine([actor]), { code: "GANDI_SPINE_QUERY" });
});

test("Spine packs namespace duplicate pages and regions, rejecting incompatible skeletons", () => {
  const uri = text => "data:text/plain;base64," + Buffer.from(text).toString("base64");
  const pack = (bone, pixel) => JSON.stringify({ version: "4.2webgl", skel: "a.json", atlas: "a.atlas", rawDataURIs: {
    "a.json": uri(JSON.stringify({ skeleton: { spine: "4.2.0" }, bones: [{ name: bone }], skins: [{ name: "default", attachments: { arm: { hand: { type: "region" } } } }] })),
    "a.atlas": uri("p.png\nsize: 1,1\nhand\n  bounds: 0,0,1,1"), "p.png": "data:image/png;base64," + pixel } });
  const first = pack("root", "AA=="), second = pack("root", "AQ==");
  const combined = JSON.parse(combinePacks([first, second], "alternate"));
  const text = key => Buffer.from(combined.rawDataURIs[key].split(",")[1], "base64").toString();
  assert.match(text(combined.atlas), /primary_hand/);
  assert.deepEqual(JSON.parse(text(combined.skel)).skins.map(s => s.name), ["default", "alternate"]);
  assert.throws(() => combinePacks([first, pack("other", "AA==")], "alternate"), { code: "GANDI_SPINE_BATCH" });
});
