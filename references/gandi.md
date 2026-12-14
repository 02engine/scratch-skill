# 02Engine / TurboWarp SB3 to Gandi IDE (CCW)

Use this when asked for a Gandi-compatible copy, including “02Engine 转 Gandi” or “转换成共创世界 SB3”. Work on the requested input. Do not edit ZIP entries by hand. Run with Node and the Skill's installed dependencies. Replace <skill> with the directory containing SKILL.md.

## Runbook

~~~sh
node <skill>/bin/scratch-skill.mjs gandi convert game.sb3 --dry-run --json
node <skill>/bin/scratch-skill.mjs gandi convert game.sb3 --output game-Gandi.sb3 --json
node <skill>/bin/scratch-skill.mjs gandi verify game-Gandi.sb3 --json
~~~

1. For an existing SB3 use the file directly, without importing or recompiling it. To convert the latest source edits, use **--project DIR** instead of the input filename. Check status first and resolve external edits. Source mode does not update the 02Engine release or its synchronization baseline. For editor-specific attachments use file mode.
2. Inspect **result.ready** even when **ok** is true. A dry run never writes an SB3. Review **extensions.missing**, **spine.batch.sites**, **warnings** and **repairs**. A graph or asset error is a nonzero exit with structured details. Fix the source, not the output ZIP.
3. If mappings are needed, pass **--map gandi.json** on preflight, conversion and verification. Choose a new output name. Paths supplied on the command line are relative to the current directory. The default is a sibling of the input or configured release, suffixed **-Gandi.sb3**. Existing files, including previous conversions, are never overwritten. Ordinary **export** and a Gandi validation profile alone do not convert a project.
4. Conversion constructs a separate candidate, reopens it, checks the block graph and registration, and compares all carried files byte for byte. Keep the exact tested SB3; do not recompile to deliver it. Report the output path, unresolved issues and runtime evidence separately. The CLI returns **runtimeTested: false** because it never executes extension scripts.

## Extension mapping

The converter copies the project into memory, preserves comments (including runtime options), lists, frames, configs, and media, normalizes layer order, assigns asset instance IDs and registers custom extensions in both **extensionURLs** and **gandi.wildExtensions**. It keeps builtin IDs without supplying scripts. The conversion is offline; URLs must remain accessible to the target runtime.

| Extension ID | Default CCW implementation |
| --- | --- |
| spinePro | https://m.ccw.site/user_projects_assets/64a2781ddbd3df14586831b90d786721.js |
| localstorage | https://m.ccw.site/user_projects_assets/0c3227a1b1135fd263ef5fe8aee4b4c6.js |

An explicit mapping overrides an existing registration, which takes priority over the defaults. Use the exact ID, not the display name. Map only IDs present in the project. Example shape (replace the example URL and IDs):

~~~json
{
  "extensions": {
    "customId": "https://example.org/gandi-compatible.js",
    "platformId": "builtin"
  }
}
~~~

Check each missing ID against a known compatible implementation or a trusted Gandi export. Compare IDs, opcodes, argument names, menus, block types and reporter semantics. Use [static inspection](extensions.md) before runtime tests. A URL change cannot implement an incompatible API. Use **builtin** only for confirmed platform extensions. Do not guess URLs, register all unknown extensions as builtin, or attach JS as a new asset. Missing CCW editor JS placeholders are removed only if the exact hash is already registered. Existing files are retained. Do not infer missing images or sounds.

## Procedures and SpinePro

Calls are matched to local or global prototypes, including forward references. Argument IDs are mapped by identity or declared order. Warp, scope, reporter metadata and return sockets follow Gandi conventions. Missing definitions or ambiguous socket mappings need a source fix. Tests should include same-name local functions, global reporters, boolean inputs and a return value that actually affects play.

Spine queries require **fields.KEY** and **mutation.key** to agree. Retain live reporter inputs and dynamic arguments such as **ARG_ID**. A detached example reporter can have empty inputs. Menu repair is limited to uniquely owned shadows. Check that bone lookups still work after an IDE save.

### Optional dual-atlas clone loader

The pinned CCW SpinePro build can lose earlier textures when multiple 4.2 rigs are loaded in sequence. Check for solid rectangles and incorrect costumes even when all actors report ready. Most projects should omit **spineBatch**. The adapter recognizes a specific serial clone-loader pattern; other projects require manual runtime review. A detected site blocks export until reviewed.

Example from AlphaByte (names are project data, not defaults):

~~~json
{
  "spineBatch": {
    "target": "Cast",
    "after": "建立舞台",
    "skinList": "地区衣装",
    "secondarySkin": "harbour"
  }
}
~~~

- **target** is the sprite that creates numbered clones on **after**, a stage broadcast-and-wait. The original resets its index to zero. The clone initialization waits for ready count = index minus one and selects configuration 1 for the first clone, 2 otherwise. Confirm the setup runs only once per group and that no other script expects the old gate.
- The configuration list must have one consumer and two inline Spine 4.2 JSON configs, each with one PNG page, identical rig/animation data and a default first skin. The primary rig has one skin. The secondary outfit list **skinList** starts with default; **secondarySkin** is a fresh name for that first outfit. Confirm that only secondary actors use that list and that their default skin is explicitly selected.
- The adapter combines the pages, namespaces primary regions, and broadcasts to existing clones after setup. It does not merge arbitrary characters. For different rigs, linked meshes, skin-specific deform tracks, binary data or different loading logic, author the target-specific loader in a separate source project. Do not remove a wait or merge incompatible skeletons to pass a check.

## Runtime acceptance

Run the exact converted file in Gandi IDE or an explicitly identified Gandi VM. The default Skill preview runs 02Engine and cannot prove Gandi compatibility. Confirm stage size, frame rate, bounds and clone behavior; inspect custom blocks for lost arguments, unknown opcodes or detached menus. Exercise controls, sound, storage and all relevant skins. Save a separate SB3 in Gandi, reopen it and repeat. Compare observable state, extension URLs, query keys, calls and assets, not ZIP bytes or generated block IDs. A Gandi editor can serialize a different valid layout; **verify** checks this converter's output conventions. A structural pass does not prove rendering, remote extension availability or cloud publication.
