# Synchronization Protocol

Run `status --json` before editing. `source-only` means build from source, `sb3-only` means pull graphical edits, and `both-changed` requires a three-way merge. A conflicted project must not be exported.

`build` creates and validates a candidate without changing the common baseline. `export` atomically replaces the configured formal output only after validation and then records the new baseline. Import, pull, merge, and export must preserve a recoverable state before replacing user-authored representations.

`diff` compares source and the configured input SB3 semantically without changing either side. `resolve <conflict-id> --take source|external` records a resolution; run `merge` again to apply it.
