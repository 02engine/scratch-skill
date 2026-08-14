# Project Format

Each managed project has one `scratch.project.json`. All configured paths resolve inside that project directory.

```text
project/
|-- scratch.project.json
|-- src/
|   |-- project.json
|   |-- stage/
|   `-- sprites/<sprite>/
|-- assets/
|   |-- costumes/
|   `-- sounds/
|-- extensions/
|   |-- registry.json
|   `-- vendor/
|-- tests/
|-- .scratch-build/
`-- .scratch-sync/
```

`scratch.project.json` defines source, asset, extension, test, candidate, synchronization, input SB3, and output SB3 paths. It also defines runtime settings, compatibility profiles, synchronization policy, and build behavior.

`src/project.json` stores project-level SB3 metadata, extension IDs and URLs, monitor data, target order, and fields that do not belong to one target. It is authoritative for extensions present in an imported project.

Each target directory contains `target.json`, `data.json`, `workspace.json`, and `scripts/*.scratch.js`. Assets are ordinary editable files below `assets/costumes` and `assets/sounds`; `target.json` stores their order, centers, format, and file paths.

`target.json` stores target properties and ordered costume/sound records. `data.json` declares variables, lists, and broadcasts with stable IDs. `workspace.json` preserves detached comments. The `scripts` directory contains one top-level block graph per DSL file.

`extensions/registry.json` is tool-managed installation metadata. Added custom extensions are pinned under `extensions/vendor` with a content hash and embedded into `src/project.json` as a data URL. Imported extension declarations can exist without a registry record and are still discovered from project metadata.

Never edit `.scratch-sync` manually. It contains the last common project representation, hashes, conflicts, and backups used by synchronization.

The candidate in `.scratch-build` is disposable. The configured output SB3 is formal output and is replaced only through validated export.
