# Scratch DSL

The canonical DSL is the JavaScript-like call format emitted by `scratch-skill import`. One top-level script is stored per `.scratch.js` file. Keep `// blockId:` metadata because it stabilizes subsequent graphical-editor round trips.

Use `scratch-skill blocks search <text> --json` and `scratch-skill blocks describe <opcode> --json` before writing unfamiliar blocks. Variables, lists, and broadcasts must be declared in the target's `data.json`; field metadata binds calls to the stable declaration ID.

Unknown extension opcodes must be preserved. Do not replace or delete them merely because their runtime implementation is unavailable.
