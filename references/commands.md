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
serve [--sb3 <file>] [--host 127.0.0.1] [--port <port>]
run [--wait <ms>]
test [--file <test.json>]
```

`serve` hosts structural diagnostics and keeps running until interrupted. `run` and `test` use the configured runtime adapter. The built-in Scratch VM adapter is optional; editor-specific behavior requires a suitable external adapter.

## Output And Errors

Use `--json` for a stable envelope. Success is written to stdout with `ok: true`. Errors use a nonzero exit code and include `error.code`, `error.message`, and structured `error.details`. Use `--debug` only when a stack trace is needed.
