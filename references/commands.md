# Command Reference

Use `scratch-skill <command> --project <directory> --json`. If the binary is not linked, run `node <skill-root>/bin/scratch-skill.mjs` instead. Paths may point to a project directory or its `scratch.project.json`.

## Project And Synchronization

```text
init [directory] --name <name>             Create a source project.
import <file.sb3> --project <directory>    Decompile an SB3 into a source project.
inspect                                    Summarize source content.
status                                     Compare source, external SB3, and baseline.
pull                                       Import external-only editor changes.
merge                                      Three-way merge concurrent changes.
resolve <conflict-id> --take source|external
resolve <conflict-id> --value <json>       Record a conflict resolution.
diff                                       Compare current representations.
clean                                      Remove configured disposable build output.
```

Run `status` before changing an imported project. Follow its `recommendedAction`.

## Build And Validation

For a separate Gandi IDE release, follow [02Engine to Gandi](gandi.md). File mode works without a project directory.

~~~text
gandi convert [input.sb3 | --project <dir>] [--map <file.json>] [--output <new.sb3>] [--dry-run] --json
gandi verify <converted.sb3> [--map <file.json>] --json
~~~

```text
build [--output <candidate.sb3>]            Compile source to a candidate.
validate [--sb3 <file.sb3>]                Validate source or an SB3 candidate.
roundtrip                                  Compile/decompile and compare semantics.
export                                     Validate and atomically update formal output.
diagnostics                                Report project and runtime diagnostics.
performance                                Report structural performance indicators.
```

## Targets, Assets, And Blocks

```text
target list
target add --name <name> [--stage]
target remove <name>
asset list
blocks search <query> [--project <dir>]
blocks describe <full-opcode> [--project <dir>]
```

Pass `--project` to block queries when a custom extension is involved so the dynamic extension catalog is loaded.

## Extensions

```text
extension sources
extension list [--available false]
extension search <query> [--source <source>] [--timeout <ms>]
extension inspect <id|file|url> [--timeout <ms>]
extension add <id|file|url> [--source <source>] [--name <name>] [--timeout <ms>]
extension register <file>                  Legacy local-file alias.
extension remove <id>
extension docs <id> [opcode]
extension blocks <id>
```

All extension commands except `sources` require `--project`. See [extensions.md](extensions.md) for supported sources and trust boundaries.

## Runtime

```text
serve [--sb3 <file>] [--editor-url <url>] [--host 127.0.0.1] [--port <port>]
run [--open] [--editor-url <url>] [--host 127.0.0.1] [--port <port>] [--wait <ms>]
test [--file <test.json>]
```

`run` and `serve` use the real 02Engine runtime by default. They build or serve the candidate SB3 with CORS and keep a local Mini Embed Debugger alive until Ctrl+C. The output includes `debugUrl` (open this in a browser), `embedUrl` (the raw runtime page), `projectUrl`, `metadataUrl`, and the adapter. The debugger embeds the real `embed.html`, shows project/target/block/extension metadata, supports reload/green-flag restart, opening the raw embed, copying its URL, and downloading the SB3. `--open` opens `debugUrl`. The lower-level API still accepts an explicit external adapter when needed; the CLI's normal path remains 02Engine. `test` remains deterministic and uses the configured VM adapter.

## Output And Errors

Use `--json` for a stable envelope. Success is written to stdout with `ok: true`. Errors use a nonzero exit code and include `error.code`, `error.message`, and structured `error.details`. Use `--debug` only when a stack trace is needed.
