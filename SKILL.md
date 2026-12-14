---
name: scratch-skill
description: Build, inspect, import, synchronize, validate, run and test Scratch projects. Convert 02Engine or TurboWarp SB3 to Gandi IDE (CCW, 共创世界) with extension mapping, procedure adaptation and SpinePro checks. Use for Scratch DSL round trips, editor changes, sprites, assets, variables, lists, broadcasts, procedures, clones, extensions and runtime diagnosis.
---

# Scratch Skill

Use the bundled `scratch-skill` CLI; do not edit SB3 ZIP internals by hand or require an adjacent GUI or VM checkout. Use a project directory containing `scratch.project.json` for authoring. A direct format conversion can start from an existing SB3.

## 02Engine / TurboWarp to Gandi IDE (CCW)

For Gandi conversion or a separate Gandi SB3, read [gandi.md](references/gandi.md) first. Use `gandi convert game.sb3 --dry-run --json` or `gandi convert --project <dir> --dry-run --json`. Inspect `result.ready`, missing extensions and Spine batch sites. Resolve blockers and repeat without `--dry-run` to a fresh output. Run `gandi verify <output.sb3> --json` and test in Gandi, including a native save/reopen. Report structural and runtime results separately. The normal `export` command does not convert platforms.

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

`serve` and `run` start the bundled Mini Embed Debugger with 02Engine by default. It serves the candidate SB3 locally and embeds the external `embed.html`, so Worker/Canvas/extension projects execute in their native runtime. The debugger also shows structural metadata and provides reload, raw-embed, copy-link, and SB3-download controls. The lower-level runtime API can target another external editor explicitly; the normal CLI path stays on 02Engine. Configure `runtime.editorUrl` or `--editor-url` when the local 02Engine address differs.

For browser/editor validation, open the `debugUrl` printed by `run` or `serve` with a browser automation tool. The core Skill does not require a GUI checkout: the Mini Embed Debugger provides deterministic project diagnostics alongside native editor execution. Keep GUI-specific click, drag, keyboard, screenshot, and FPS drivers outside the core package and register them as project adapters when available.

When `scratch-vm` is installed as the optional dependency, use `src/runtime/vm-adapter.js` for green-flag/broadcast/variable smoke tests. Its absence is a supported offline mode, not a failure of the compiler.

`roundtrip` and `diff` report both samples and categorized differences. Semantic comparison normalizes editor-local block IDs and equivalent empty text shadows, but still reports changes to opcodes, fields, inputs, mutations, declarations, assets, and project metadata.
