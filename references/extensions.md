# Extensions

## Contents

- Discovery sources
- Query workflow
- Add and remove workflow
- Block documentation and DSL
- Imported and unknown extensions
- Security and portability

## Discovery Sources

List supported sources without opening a project:

```powershell
scratch-skill extension sources --json
```

Catalog sources include Scratch built-ins, 02Engine, TurboWarp, AstraEditor, PenguinMod, Mist, and SharkPool. CCW uses an exact ID lookup (`extension search <id> --source ccw`). Local JavaScript files and arbitrary HTTPS URLs are direct sources.

Remote catalogs are convenience indexes, not trusted execution environments. Source availability and target-platform compatibility can change independently.

## Query Workflow

Search one source, then inspect the selected extension before adding it:

```powershell
scratch-skill extension search canvas --source 02engine --project C:\work\game --json
scratch-skill extension inspect https://example.com/canvas.js --project C:\work\game --json
```

Use `--source all` to query all JSON/module catalogs. Partial catalog failures are returned in `errors`; successful providers still return results. Use an exact ID or name when adding from a catalog.

List installed and available built-ins:

```powershell
scratch-skill extension list --project C:\work\game --json
```

## Add And Remove Workflow

```powershell
# Scratch built-in
scratch-skill extension add pen --source builtin --project C:\work\game --json

# Remote gallery
scratch-skill extension add canvas --source 02engine --project C:\work\game --json

# CCW ID
scratch-skill extension add <extension-id> --source ccw --project C:\work\game --json

# Local file or direct URL
scratch-skill extension add C:\extensions\canvas.js --source file --project C:\work\game --json
scratch-skill extension add https://example.com/canvas.js --source url --project C:\work\game --json

scratch-skill extension remove canvas --project C:\work\game --json
```

Adding custom code downloads or reads it once, checks JavaScript syntax, computes SHA-256, pins a copy in `extensions/vendor`, records its origin, and embeds the pinned source in project metadata. Later builds do not depend on the original catalog URL. Removing an extension updates project metadata and removes only the owned vendored file.

`extension register <file>` remains as a compatibility alias for `extension add <file> --source file`.

## Block Documentation And DSL

The analyzer parses source with Acorn and statically resolves common literal `getInfo()` forms. It never runs the extension to discover blocks.

```powershell
scratch-skill extension docs canvas --project C:\work\game --json
scratch-skill extension docs canvas drawLine --project C:\work\game --json
scratch-skill extension blocks canvas --project C:\work\game --json
scratch-skill blocks describe canvas_drawLine --project C:\work\game --json
```

Rich documentation includes extension ID, colors, menus, block type, arguments, defaults, branch count, full SB3 opcode, DSL signature, and example. Use the returned exact full opcode and argument names when writing source.

Static extraction handles object and array literals, constants, Scratch block/argument constants, simple string templates, and common translation wrappers. Dynamically constructed `getInfo()` results may yield only fallback opcodes. In that case preserve existing blocks or obtain trusted runtime documentation before authoring new calls.

## Imported And Unknown Extensions

On SB3 import, extension IDs and `extensionURLs` remain in `src/project.json`. Built-ins and embedded data-URL extensions are immediately queryable even when `extensions/registry.json` does not exist. Remote-reference extensions remain preserved; download and add the exact source if rich docs are needed.

Unknown blocks survive the source/SB3 round trip as raw IR. Preservation does not imply the bundled runtime can execute that extension.

## Security And Portability

- Treat third-party extension source as untrusted.
- Querying and documentation analysis do not execute extension code.
- Adding pins the code but does not prove it is safe or compatible.
- Runtime testing may execute extension code; do so only for a trusted extension in an appropriate runtime.
- Validate against every configured target profile before export.
- Hardware, browser permission, unsandboxed, or editor-specific extensions may require their native runtime even when the SB3 is structurally valid.
