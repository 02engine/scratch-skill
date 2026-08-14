# Testing And Runtime Validation

## Validation Layers

1. Run `validate` on source to catch configuration, declarations, DSL, and asset errors.
2. Run `build` to create the configured candidate SB3.
3. Run `validate --sb3 <candidate>` for archive, block graph, asset, and compatibility checks.
4. Run `roundtrip` after importing or changing serialization-sensitive logic.
5. Run runtime tests for behavior changes.
6. Export only after the relevant layers pass.

## Runtime Tests

Tests are JSON files under the configured test directory. A typical test starts the project, waits for state, applies input, and asserts observable values:

```json
{
  "format": "scratch-runtime-test/v1",
  "name": "start broadcast initializes state",
  "steps": [
    { "action": "greenFlag" },
    { "action": "broadcast", "name": "start" },
    { "waitFor": { "variable": ["Stage", "state"], "equals": "playing" } },
    { "assert": { "runtimeErrors": 0 } }
  ]
}
```

Run one file with `scratch-skill test --file <file> --project <dir> --json`, or run the configured suite without `--file`.

## Runtime Choice

The bundled structural harness is deterministic and standalone. When optional `scratch-vm` is installed, the VM adapter supports green flag, broadcasts, waits, and variable/list assertions. Use a 02Engine, TurboWarp, or Gandi adapter when the project relies on that editor's extensions or runtime semantics.

Structural success is not proof that a platform-specific extension executes correctly. Record the runtime used in the final report.

## Browser And Visual QA

Use `serve` to expose candidate diagnostics. For actual stage screenshots, pointer gestures, keyboard input, clone inspection, and FPS measurement, use a connected runtime/editor adapter plus browser automation. Verify the configured stage aspect ratio and coordinate conversion; do not infer Scratch coordinates from raw screenshot pixels.

For rendering changes, inspect at least the initial frame, an interaction frame, and a later steady-state frame. Check blank output, stale clones, layer ordering, asset load failures, runtime errors, and long-frame growth.

## Performance

Measure behavior over time, not only immediately after green flag. Track clone count, active threads, block execution rate, frame time, memory growth, and asset/network failures where the adapter exposes them. Reproduce performance problems with a fixed seed and a bounded action sequence.

Do not weaken correctness limits solely to make a benchmark pass. First identify whether time is spent in Scratch scripts, clone churn, extension calls, rendering, or asset loading.
