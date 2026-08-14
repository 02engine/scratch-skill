---
name: scratch-skill
description: Build, inspect, import, decompile, modify, synchronize, validate, run, and test Scratch SB3 projects through a source-first multi-file workflow. Use for creating or editing Scratch, TurboWarp, 02Engine, or Gandi projects; converting SB3 projects to editable Scratch DSL and back; preserving user edits made in graphical editors; managing sprites, assets, variables, lists, broadcasts, procedures, clones, and extensions; or diagnosing project structure and runtime behavior.
---

# Scratch Skill

Treat every Scratch work as a project directory containing `scratch.project.json`. Use the bundled `scratch-skill` CLI; do not edit SB3 ZIP internals by hand and do not require an adjacent Scratch GUI or VM checkout.

## Workflow

1. Locate the project with `scratch-skill status --project <dir> --json`. If no project exists, use `init` for a new work or `import <file.sb3>` for an existing work.
2. Follow `recommendedAction`: pull external-only changes, merge concurrent changes, or continue with source-only changes. Never overwrite an externally edited SB3 without this check.
3. Read `scratch.project.json`, the relevant target metadata, and only the relevant `.scratch.js` files. Query unfamiliar blocks with `blocks describe` before writing them.
4. Edit source, target metadata, data declarations, or assets locally. Keep Scratch logic in canonical block-call DSL rather than ordinary JavaScript control flow.
5. Run `validate --level source`, then `build`, then `validate --level sb3` with every configured compatibility profile.
6. Run relevant project tests through the bundled runtime harness when the change affects behavior or rendering.
7. Use `export` only after validation and tests pass. Export writes atomically and advances the synchronization base.

## Safety

- Keep `.scratch-sync/` tool-owned; do not manually edit synchronization state.
- Preserve unknown extension blocks through raw IR instead of dropping them.
- Stop and report structured conflicts when the same semantic field changed in source and SB3.
- Write candidates under the configured build directory before replacing formal outputs.
- Read [project-format.md](references/project-format.md) when changing project structure, [scratch-dsl.md](references/scratch-dsl.md) when writing scripts, and [sync-protocol.md](references/sync-protocol.md) for pull or merge work.
- Read [extensions.md](references/extensions.md) before adding or editing extension blocks. Query docs statically before writing DSL; never execute an untrusted extension merely to discover its block definitions.
- Read [testing.md](references/testing.md) for runtime tests, browser QA, compatibility checks, or performance work. Read [commands.md](references/commands.md) for complete CLI syntax.

## Commands

Run `node <skill-root>/bin/scratch-skill.mjs <command>` if the package binary is not linked. Prefer `--json` for machine-readable results.

Core commands: `init`, `import`, `inspect`, `status`, `pull`, `merge`, `resolve`, `diff`, `build`, `validate`, `roundtrip`, `export`, `clean`, `target list/add/remove`, `asset list`, `blocks search/describe`, `extension sources/list/search/add/remove/inspect/docs/blocks`, `serve`, `run`, `test`, `diagnostics`, and `performance`.

`serve` starts the bundled structural Runtime Harness. It is intentionally independent from Scratch VM: use it for project structure, assets, validation, and browser diagnostics. Configure an optional external VM/editor adapter only when the target runtime itself must execute the project.

For browser/editor validation, use the harness URL with a browser automation tool or an existing 02Engine/TurboWarp/Gandi adapter. The core Skill does not require a GUI checkout: `serve` provides deterministic project diagnostics, while `run` and `test` use the optional VM adapter when installed. Keep GUI-specific launch, click, drag, keyboard, screenshot, and FPS drivers outside the core package and register them as project adapters when available.

When `scratch-vm` is installed as the optional dependency, use `src/runtime/vm-adapter.js` for green-flag/broadcast/variable smoke tests. Its absence is a supported offline mode, not a failure of the compiler.

`roundtrip` and `diff` report both samples and categorized differences. Semantic comparison normalizes editor-local block IDs and equivalent empty text shadows, but still reports changes to opcodes, fields, inputs, mutations, declarations, assets, and project metadata.
