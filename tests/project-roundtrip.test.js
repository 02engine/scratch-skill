import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { importProject, buildProject, roundtripProject } from "../src/commands/core.js";
import { loadProject } from "../src/config/load.js";
import { md5 } from "../src/project/util.js";

const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0h10v10H0z" fill="#39a"/></svg>');

const makeFixture = async file => {
  const assetId = md5(svg);
  const project = {
    targets: [{
      isStage: true, name: "Stage", variables: { score: ["score", 0] }, lists: { log: ["log", []] }, broadcasts: { begin: "begin" },
      blocks: {
        hat: { opcode: "event_whenflagclicked", next: "set", parent: null, inputs: {}, fields: {}, shadow: false, topLevel: true, x: 10, y: 20 },
        set: { opcode: "data_setvariableto", next: "send", parent: "hat", inputs: { VALUE: [1, [4, 1]] }, fields: { VARIABLE: ["score", "score"] }, shadow: false, topLevel: false },
        send: { opcode: "event_broadcast", next: null, parent: "set", inputs: { BROADCAST_INPUT: [1, [11, "begin", "begin"]] }, fields: {}, shadow: false, topLevel: false },
        list: [13, "log", "log", 300, 80]
      }, comments: { note: { blockId: "set", x: 0, y: 0, width: 200, height: 100, minimized: false, text: "set initial score" } },
      currentCostume: 0, costumes: [{ assetId, name: "backdrop", md5ext: `${assetId}.svg`, dataFormat: "svg", rotationCenterX: 5, rotationCenterY: 5 }], sounds: [], volume: 100, layerOrder: 0, tempo: 60, videoTransparency: 50, videoState: "on", textToSpeechLanguage: null,
      platformSpecific: { preserved: true }
    }], monitors: [], extensions: [], meta: { semver: "3.0.0", vm: "fixture", agent: "fixture" }, extensionStorage: { sample: { value: 1 } }
  };
  const zip = new JSZip();
  zip.file("project.json", JSON.stringify(project));
  zip.file(`${assetId}.svg`, svg);
  await fs.writeFile(file, await zip.generateAsync({ type: "nodebuffer" }));
};

test("import, compile, and semantic round-trip are independent", async t => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-skill-test-"));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const input = path.join(temp, "fixture.sb3");
  const root = path.join(temp, "source");
  await makeFixture(input);
  const imported = await importProject({ sb3: input, directory: root });
  assert.equal(imported.semanticRoundtrip.equal, true, JSON.stringify(imported.semanticRoundtrip));
  const loaded = await loadProject(root);
  const built = await buildProject(loaded);
  assert.ok(built.bytes > 0);
  assert.equal(built.project.targets[0].platformSpecific.preserved, true);
  assert.equal(built.project.extensionStorage.sample.value, 1);
  const roundtrip = await roundtripProject(loaded);
  assert.equal(roundtrip.semantic.equal, true);
});
