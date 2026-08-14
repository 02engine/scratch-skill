# Scratch DSL

The canonical DSL is the JavaScript-like block-call format emitted by `scratch-skill import`. It is parsed as syntax and is not ordinary JavaScript executed by Node.

## Contents

- File and call structure
- Inputs, fields, and substacks
- Hats and sequential blocks
- Symbols and stable IDs
- Extensions and unknown blocks
- Safe editing workflow

## File And Call Structure

Store one top-level Scratch script per `scripts/*.scratch.js` file. A call uses the category and opcode suffix:

```js
event.whenflagclicked({}, () => {
  motion.gotoxy({ X: 0, Y: 0 });
  looks.say({ MESSAGE: "ready" });
});
```

The compiler maps this to `event_whenflagclicked`, `motion_gotoxy`, and `looks_say`. Identifiers containing punctuation use the escaped names emitted by the importer. Do not guess these names: query the catalog.

## Inputs, Fields, And Substacks

Pass named inputs and fields in one object. Primitive values create the appropriate Scratch shadow blocks. Reporter and Boolean calls may be nested:

```js
control.if({
  CONDITION: operator.gt({ OPERAND1: sensing.timer({}), OPERAND2: 10 }),
  SUBSTACK: () => {
    looks.say({ MESSAGE: "time" });
  }
});
```

Use `SUBSTACK`, `SUBSTACK2`, and subsequent names exactly as returned by `blocks describe`. A Hat or event call takes the following stack as a callback argument. Ordinary command blocks continue as sequential statements and do not take a callback.

## Hats And Sequential Blocks

```js
event.whenbroadcastreceived({ BROADCAST_OPTION: "start" }, () => {
  looks.show({});
  control.wait({ DURATION: 0.2 });
  looks.hide({});
});
```

Declare the broadcast in the Stage `data.json`. Imported field metadata and block comments may appear beside calls; retain them when they carry stable IDs or workspace information.

## Symbols And Stable IDs

Variables, lists, and broadcasts live in the target `data.json`. Keep their `id` values stable. A sprite can resolve its local symbols and Stage globals; broadcasts are Stage declarations. Keep importer-emitted `// blockId:` and position metadata because they stabilize later graphical-editor round trips.

Do not hand-generate serialized Scratch primitives such as broadcast menus or clone dropdown arrays. Write DSL calls and let the compiler create valid SB3 input structures.

## Extensions And Unknown Blocks

Load project-aware block metadata before editing:

```powershell
scratch-skill blocks search canvas --project C:\work\game --json
scratch-skill blocks describe worldCanvas2d_draw --project C:\work\game --json
scratch-skill extension docs worldCanvas2d --project C:\work\game --json
```

Known extension calls use the same `extensionId.opcode({...})` syntax. The full SB3 opcode is returned by `extension docs` or `blocks describe`. See [extensions.md](extensions.md) for installation and static analysis.

Unknown extension opcodes must remain in raw imported form. Do not replace, rename, or delete them merely because their runtime implementation or rich documentation is unavailable.

## Safe Editing Workflow

Use `scratch-skill blocks search <text> --json` and `scratch-skill blocks describe <opcode> --json` before writing unfamiliar blocks. Variables, lists, and broadcasts must be declared in the target's `data.json`; field metadata binds calls to the stable declaration ID.

After editing, run source validation, build a candidate, then validate the SB3. For an imported project, also run `roundtrip` before formal export.
