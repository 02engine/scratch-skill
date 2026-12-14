#!/usr/bin/env node
import path from "node:path";
import { loadProject } from "../src/config/load.js";
import { ScratchSkillError } from "../src/project/errors.js";
import {
  blockDescribe, blockSearch, buildProject, cleanProject, diffProject, exportProject, extensionInspect, extensionRegister, getStatus, listAssets, listTargets,
  addTarget, diagnosticsProject, importProject, initProject, inspectProject, mergeProject, performanceProject, pullProject, removeTarget, resolveConflict,
  roundtripProject, runProject, testProject, validateProject, extensionAdd, extensionBlocks, extensionDocs, extensionList, extensionRemove, extensionSearch, extensionSources
} from "../src/commands/core.js";

const argv = process.argv.slice(2);
const positionals = [];
const options = {};
for (let index = 0; index < argv.length; index += 1) {
  const value = argv[index];
  if (!value.startsWith("--")) { positionals.push(value); continue; }
  const [key, inline] = value.slice(2).split("=", 2);
  if (inline !== undefined) options[key] = inline;
  else if (argv[index + 1] && !argv[index + 1].startsWith("--")) options[key] = argv[++index];
  else options[key] = true;
}

const json = options.json === true;
const command = positionals.shift();
const help = `scratch-skill <command> [options]

Project:  init, import, inspect, status, clean
Build:    build, validate, roundtrip, export
Gandi:    gandi convert [input.sb3 | --project <dir>] [--map <file.json>] [--dry-run] [--output <new.sb3>]
          gandi verify <converted.sb3> [--map <file.json>]
Catalog:  blocks search <query>, blocks describe <opcode>
Extension: extension sources|list|search|add|remove|inspect|docs|blocks
Runtime:   run|serve [--open] [--editor-url <url>]   (02Engine embed debugger)

Common options:
  --project <path>   Project directory or scratch.project.json
  --json             Emit a stable JSON envelope
`;

const print = result => {
  if (json) process.stdout.write(`${JSON.stringify({ ok: true, command, result }, null, 2)}\n`);
  else if (typeof result === "string") process.stdout.write(`${result}\n`);
  else process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
};

const projectPath = () => options.project || process.cwd();
const optionalProject = async () => {
  try { return await loadProject(projectPath()); }
  catch (error) {
    if (error instanceof ScratchSkillError && error.code === "PROJECT_NOT_FOUND") return null;
    throw error;
  }
};
const requireArgument = (value, message) => {
  if (!value) throw new ScratchSkillError("ARGUMENT_REQUIRED", message);
  return value;
};

try {
  let result;
  if (!command || command === "help" || options.help) result = help;
  else if (command === "gandi") {
    const { gandiCommand } = await import("../src/commands/gandi.js");
    result = await gandiCommand(positionals, options);
  }
  else if (command === "init") result = await initProject({ directory: positionals[0] || options.project, name: options.name });
  else if (command === "import") {
    const sb3 = positionals[0] || options.sb3;
    if (!sb3) throw new ScratchSkillError("ARGUMENT_REQUIRED", "import requires an SB3 path.");
    result = await importProject({ sb3, directory: options.project, name: options.name });
  } else if (command === "blocks") {
    const action = positionals.shift();
    const value = positionals.join(" ");
    const loaded = await optionalProject();
    if (action === "search") result = await blockSearch(value, loaded);
    else if (action === "describe") result = await blockDescribe(value, loaded);
    else throw new ScratchSkillError("UNKNOWN_SUBCOMMAND", "blocks requires search or describe.", { action });
  } else if (command === "extension" && positionals[0] === "sources") {
    positionals.shift();
    result = extensionSources();
  } else {
    const loaded = await loadProject(projectPath());
    if (command === "inspect") result = await inspectProject(loaded);
    else if (command === "status") result = await getStatus(loaded);
    else if (command === "build") result = await buildProject(loaded, { output: options.output });
    else if (command === "validate") result = await validateProject(loaded, { sb3: options.sb3 });
    else if (command === "roundtrip") result = await roundtripProject(loaded);
    else if (command === "pull") result = await pullProject(loaded);
    else if (command === "merge") result = await mergeProject(loaded);
    else if (command === "resolve") {
      const id = positionals[0];
      if (!id) throw new ScratchSkillError("ARGUMENT_REQUIRED", "resolve requires a conflict ID.");
      let value;
      if (options.value !== undefined) {
        try { value = JSON.parse(options.value); } catch (error) { throw new ScratchSkillError("INVALID_JSON_VALUE", "--value must contain valid JSON.", { cause: error.message }); }
      }
      result = await resolveConflict(loaded, { id, take: options.take, value });
    }
    else if (command === "export") result = await exportProject(loaded);
    else if (command === "clean") result = await cleanProject(loaded);
    else if (command === "diff") result = await diffProject(loaded);
    else if (command === "target") {
      const action = positionals.shift();
      if (action === "list") result = await listTargets(loaded);
      else if (action === "add") result = await addTarget(loaded, { name: options.name || positionals[0], stage: options.stage === true });
      else if (action === "remove") result = await removeTarget(loaded, options.name || positionals[0]);
      else throw new ScratchSkillError("UNKNOWN_SUBCOMMAND", "target supports list, add, and remove.", { action });
    } else if (command === "asset") {
      if (positionals.shift() !== "list") throw new ScratchSkillError("UNKNOWN_SUBCOMMAND", "asset currently supports list.");
      result = await listAssets(loaded);
    }
    else if (command === "extension") {
      const action = positionals.shift();
      const value = positionals.shift();
      if (action === "sources") result = extensionSources();
      else if (action === "list") result = await extensionList(loaded, { includeAvailable: options.available !== "false" });
      else if (action === "search") result = await extensionSearch(loaded, [value, ...positionals].filter(Boolean).join(" "), { source: options.source || "builtin", timeoutMs: Number(options.timeout) || undefined });
      else if (action === "add") result = await extensionAdd(loaded, requireArgument(value, "extension add requires an id, file, or URL."), { source: options.source || null, name: options.name || null, timeoutMs: Number(options.timeout) || undefined });
      else if (action === "remove") result = await extensionRemove(loaded, requireArgument(value, "extension remove requires an installed extension id."));
      else if (action === "inspect") result = await extensionInspect(loaded, requireArgument(value, "extension inspect requires an extension id, file, or URL."), { timeoutMs: Number(options.timeout) || undefined });
      else if (action === "register") result = await extensionRegister(loaded, requireArgument(value, "extension register requires a local JavaScript file."), { name: options.name || null });
      else if (action === "docs") result = await extensionDocs(loaded, requireArgument(value, "extension docs requires an extension id."), positionals[0] || options.opcode || null);
      else if (action === "blocks") result = await extensionBlocks(loaded, requireArgument(value, "extension blocks requires an extension id."));
      else throw new ScratchSkillError("UNKNOWN_SUBCOMMAND", "extension requires sources, list, search, add, remove, inspect, register, docs, or blocks.", { action });
    } else if (command === "serve") {
      const { createHarnessServer } = await import("../src/runtime/harness.js");
      const candidate = options.sb3 || (await buildProject(loaded)).file;
      const serveAdapter = options.adapter && options.adapter !== "builtin" ? options.adapter : "02engine";
      const configuredEditorUrl = loaded.config.runtime?.editorUrl;
      const serveEditorUrl = options.editorUrl || options["editor-url"] || (serveAdapter === "gandi" && configuredEditorUrl === "http://127.0.0.1:8601/" ? undefined : configuredEditorUrl);
      const harness = await createHarnessServer({ sb3: candidate, adapter: serveAdapter, editorUrl: serveEditorUrl, host: options.host || "127.0.0.1", port: Number(options.port) || 0 });
      result = { mode: "external", adapter: harness.adapter || options.adapter || loaded.config.runtime?.adapter || "02engine", debugUrl: harness.debugUrl || harness.url, embedUrl: harness.embedUrl, projectUrl: harness.projectUrl, metadataUrl: harness.metadataUrl, message: "Mini Embed Debugger is running. Press Ctrl+C to stop it." };
      if (!json) print(result); else print(result);
      const shutdown = async () => { await harness.close(); process.exit(0); };
      process.on("SIGINT", shutdown); process.on("SIGTERM", shutdown);
      await new Promise(() => {});
    } else if (command === "diagnostics") result = await diagnosticsProject(loaded);
    else if (command === "performance") result = await performanceProject(loaded);
    else if (command === "run") {
      result = await runProject(loaded, {
        waitMs: options.wait,
        adapter: options.adapter || "02engine",
        editorUrl: options.editorUrl || options["editor-url"],
        open: options.open === true || options.open === "true",
        host: options.host || "127.0.0.1",
        port: Number(options.port) || 0
      });
      if (result.mode === "external") {
        const close = result.close;
        const server = result.server;
        delete result.close;
        delete result.server;
        print(result);
        const shutdown = async () => { await close(); process.exit(0); };
        process.on("SIGINT", shutdown);
        process.on("SIGTERM", shutdown);
        await new Promise(() => server.on("close", () => process.exit(0)));
      }
    }
    else if (command === "test") result = await testProject(loaded, { file: options.file });
    else throw new ScratchSkillError("UNKNOWN_COMMAND", `Unknown command: ${command}`, { command });
  }
  print(result);
} catch (error) {
  const known = error instanceof ScratchSkillError;
  const payload = { ok: false, command: command || null, error: { code: known ? error.code : "UNEXPECTED_ERROR", message: error.message, details: known ? error.details : {}, ...(options.debug ? { stack: error.stack } : {}) } };
  if (json) process.stderr.write(`${JSON.stringify(payload, null, 2)}\n`);
  else {
    process.stderr.write(`[${payload.error.code}] ${payload.error.message}\n`);
    if (options.debug) process.stderr.write(`${error.stack}\n`);
  }
  process.exitCode = 1;
}
