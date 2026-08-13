# Project Format

Each managed project has one `scratch.project.json`. All configured paths resolve inside that project directory. Source is split into `src/project.json`, `src/stage`, and `src/sprites/<sprite>`.

Each target directory contains `target.json`, `data.json`, `workspace.json`, and `scripts/*.scratch.js`. Assets are ordinary editable files below `assets/costumes` and `assets/sounds`; `target.json` stores their order, centers, format, and file paths.

Never edit `.scratch-sync` manually. It contains the last common project representation, hashes, conflicts, and backups used by synchronization.
