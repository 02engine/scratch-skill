import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { analyzeExtensionSource } from "../src/extensions/analyzer.js";
import { addExtension, extensionDocs, listExtensions, removeExtension, searchExtensions } from "../src/extensions/registry.js";
import { blockDescribe, buildProject, initProject } from "../src/commands/core.js";
import { loadProject } from "../src/config/load.js";
import { readJson } from "../src/project/util.js";

const extensionSource = `(function (Scratch) {
  class DemoExtension {
    getInfo () {
      return {
        id: "demo",
        name: "Demo Extension",
        color1: "#336699",
        blocks: [{
          opcode: "echo",
          blockType: Scratch.BlockType.REPORTER,
          text: "echo [TEXT]",
          arguments: { TEXT: { type: Scratch.ArgumentType.STRING, defaultValue: "hello" } }
        }],
        menus: {}
      };
    }
    echo (args) { return args.TEXT; }
  }
  Scratch.extensions.register(new DemoExtension());
})(Scratch);`;

const response = value => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  text: async () => typeof value === "string" ? value : JSON.stringify(value)
});

test("static extension analysis produces rich block and DSL documentation", () => {
  const analyzed = analyzeExtensionSource(extensionSource, { file: "demo.js" });
  assert.equal(analyzed.parseable, true);
  assert.equal(analyzed.info.id, "demo");
  assert.equal(analyzed.info.blocks[0].fullOpcode, "demo_echo");
  assert.match(analyzed.info.blocks[0].dslSignature, /^demo\.echo\(/);
  assert.equal(analyzed.info.blocks[0].arguments.TEXT.defaultValue, "hello");
});

test("event extension documentation emits a valid callback example", () => {
  const source = extensionSource.replace(
    'opcode: "echo",\n          blockType: Scratch.BlockType.REPORTER,',
    'opcode: "whenReady",\n          blockType: Scratch.BlockType.HAT,'
  );
  const analyzed = analyzeExtensionSource(source);
  assert.equal(analyzed.info.blocks[0].example, 'demo.whenReady({ TEXT: "hello" }, () => {})');
});

test("empty extension blocks use compact valid DSL", () => {
  const source = extensionSource.replace(
    'text: "echo [TEXT]",\n          arguments: { TEXT: { type: Scratch.ArgumentType.STRING, defaultValue: "hello" } }',
    'text: "clear"'
  );
  assert.equal(analyzeExtensionSource(source).info.blocks[0].example, "demo.echo({})");
});

test("destructured Scratch constants retain block and argument types", () => {
  const source = `(Scratch => {
    const { BlockType, ArgumentType, translate } = Scratch;
    translate.setup({ en: { extensionName: "Sound Demo", play: "play [SOUND] [VOLUME]" } });
    class SoundExtension { getInfo () { return {
      id: "soundDemo", name: translate({ id: "extensionName" }),
      blocks: [{ opcode: "play", blockType: BlockType.COMMAND, text: translate({ id: "play" }), arguments: {
        SOUND: { type: ArgumentType.SOUND }, VOLUME: { type: ArgumentType.NUMBER, defaultValue: 1 }
      }}]
    }; } }
    Scratch.extensions.register(new SoundExtension());
  })(Scratch);`;
  const info = analyzeExtensionSource(source).info;
  const block = info.blocks[0];
  assert.equal(info.name, "Sound Demo");
  assert.equal(block.text, "play [SOUND] [VOLUME]");
  assert.equal(block.blockType, "command");
  assert.equal(block.arguments.SOUND.type, "sound");
  assert.equal(block.arguments.VOLUME.type, "number");
});

test("builtin and local extensions can be added, queried, compiled, and removed", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-skill-extensions-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "extension-fixture" });
  const loaded = await loadProject(root);

  await addExtension(loaded, "pen", { source: "builtin" });
  const pen = await extensionDocs(loaded, "pen");
  assert.ok(pen.blocks.some(block => block.fullOpcode.startsWith("pen_")));

  const sourceFile = path.join(root, "demo-source.js");
  await fs.writeFile(sourceFile, extensionSource, "utf8");
  const added = await addExtension(loaded, sourceFile, { source: "file" });
  assert.equal(added.id, "demo");
  assert.match(added.file, /^extensions\/vendor\/demo-/);
  const described = await blockDescribe("demo_echo", loaded);
  assert.equal(described.found, true);
  assert.equal(described.inputs.TEXT.defaultValue, "hello");
  assert.equal((await blockDescribe("demo_echo")).found, false);

  const listed = await listExtensions(loaded);
  assert.deepEqual(listed.installed.map(item => item.id).sort(), ["demo", "pen"]);
  const built = await buildProject(loaded);
  assert.ok(built.project.extensions.includes("demo"));
  assert.ok(built.project.extensions.includes("pen"));
  assert.match(built.project.extensionURLs.demo, /^data:text\/javascript;base64,/);

  await removeExtension(loaded, "demo");
  const projectMeta = await readJson(loaded.paths.projectMeta);
  assert.ok(!projectMeta.extensions.includes("demo"));
  assert.equal(projectMeta.extensionURLs?.demo, undefined);
});

test("remote provider search and add use a pinned local copy", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-skill-provider-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "provider-fixture" });
  const loaded = await loadProject(root);
  const fetchImpl = async url => {
    if (String(url).endsWith("extensions-v0.json")) return response({ extensions: [{ id: "demo", name: "Demo Extension", description: "fixture", slug: "demo", scratchCompatible: true }] });
    if (String(url).endsWith("demo.js")) return response(extensionSource);
    throw new Error(`Unexpected URL: ${url}`);
  };

  const searched = await searchExtensions(loaded, "demo", { source: "turbowarp", fetchImpl });
  assert.equal(searched.results.some(item => item.id === "demo" && item.source === "turbowarp"), true);
  const added = await addExtension(loaded, "demo", { source: "turbowarp", fetchImpl });
  assert.equal(added.source, "turbowarp");
  assert.match(added.sourceUrl, /demo\.js$/);
  assert.ok(await fs.stat(path.resolve(root, added.file)));
});

test("PenguinMod module catalogs are parsed without executing their JavaScript", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-skill-penguinmod-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "penguinmod-fixture" });
  const loaded = await loadProject(root);
  const fetchImpl = async url => {
    if (String(url).includes("PenguinMod-ExtensionsGallery")) return response('export default [{ name: "Pen+", description: "Extended pen", code: "Example/Pen.js", creator: "Tester", },];');
    if (String(url).endsWith("Example/Pen.js")) return response(extensionSource);
    throw new Error(`Unexpected URL: ${url}`);
  };
  const searched = await searchExtensions(loaded, "Pen+", { source: "penguinmod", fetchImpl });
  assert.equal(searched.results[0].url, "https://extensions.penguinmod.com/extensions/Example/Pen.js");
  const added = await addExtension(loaded, "Pen+", { source: "penguinmod", fetchImpl });
  assert.equal(added.id, "demo");
});

test("CCW search performs an exact ID lookup", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-skill-ccw-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "ccw-fixture" });
  const loaded = await loadProject(root);
  const fetchImpl = async url => {
    assert.match(String(url), /extensions\/abc$/);
    return response({ body: { eid: "abc", name: "ABC", description: "fixture", versions: [{ assetUri: "https://example.com/abc.js", version: "1" }] } });
  };
  const searched = await searchExtensions(loaded, "abc", { source: "ccw", fetchImpl });
  assert.equal(searched.errors.length, 0);
  assert.equal(searched.results[0].url, "https://example.com/abc.js");
});

test("extensions imported only through project metadata are documented and compiled", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-skill-imported-extension-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "imported-extension-fixture" });
  const loaded = await loadProject(root);
  const projectMeta = await readJson(loaded.paths.projectMeta);
  projectMeta.extensions = ["pen", "demo"];
  projectMeta.extensionURLs = { demo: `data:text/javascript;base64,${Buffer.from(extensionSource).toString("base64")}` };
  await fs.writeFile(loaded.paths.projectMeta, `${JSON.stringify(projectMeta, null, 2)}\n`, "utf8");

  const listed = await listExtensions(loaded, { includeAvailable: false });
  assert.deepEqual(listed.installed.map(item => item.id).sort(), ["demo", "pen"]);
  assert.equal((await extensionDocs(loaded, "demo", "echo")).fullOpcode, "demo_echo");
  assert.equal((await blockDescribe("demo_echo", loaded)).found, true);
  const built = await buildProject(loaded);
  assert.ok(built.project.extensions.includes("demo"));
  assert.match(built.project.extensionURLs.demo, /^data:text\/javascript;base64,/);
});
