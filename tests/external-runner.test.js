import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initProject, buildProject } from "../src/commands/core.js";
import { loadProject } from "../src/config/load.js";
import { createExternalRunSession } from "../src/runtime/external-runner.js";

test("external runner serves an SB3 and creates an embed URL", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-external-runner-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "external-runner" });
  const loaded = await loadProject(root);
  const built = await buildProject(loaded);
  const session = await createExternalRunSession({ sb3: built.file, editorUrl: "http://127.0.0.1:8601/", port: 0 });
  t.after(() => session.close());

  assert.match(session.embedUrl, /^http:\/\/127\.0\.0\.1:8601\/embed\.html\?/);
  assert.match(session.embedUrl, /project_url=http%3A%2F%2F127\.0\.0\.1%3A/);
  assert.match(session.embedUrl, /autoplay=1/);
  assert.match(session.debugUrl, /^http:\/\/127\.0\.0\.1:/);
  const projectResponse = await fetch(session.projectUrl);
  assert.equal(projectResponse.status, 200);
  assert.equal((await projectResponse.arrayBuffer()).byteLength, built.bytes);
  const metadata = await (await fetch(session.metadataUrl)).json();
  assert.equal(metadata.targets, 1);
  assert.equal(metadata.targetDetails[0].name, "Stage");
  const debug = await (await fetch(session.debugUrl)).text();
  assert.match(debug, /Mini Embed Debugger/);
  assert.match(debug, /runtimeFrame/);
  const status = await (await fetch(`${session.debugUrl}api/status`)).json();
  assert.equal(status.embedUrl, session.embedUrl);
});

test("external runner converts an editor route to embed.html", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "scratch-external-editor-route-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await initProject({ directory: root, name: "external-editor-route" });
  const loaded = await loadProject(root);
  const built = await buildProject(loaded);
  const session = await createExternalRunSession({ sb3: built.file, editorUrl: "http://127.0.0.1:8601/editor?locale=zh", port: 0 });
  t.after(() => session.close());
  assert.match(session.embedUrl, /^http:\/\/127\.0\.0\.1:8601\/embed\.html\?/);
  assert.match(session.embedUrl, /locale=zh/);
});
