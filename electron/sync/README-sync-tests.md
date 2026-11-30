# Sync tests without devices

Two tests drive production sync code between in-process libraries (real SQLite files, in-memory transport):

- `syncEdgeLibrary.integration.test.ts` syncs a frozen library of awkward content between desktops and a phone.
- `syncSimulator.integration.test.ts` lets two computers and a phone act and sync in a seeded random order, then runs
  a few fixed sequences.

Once a sync has settled, four things must hold: every device has the same inventory and user-visible content; every
edit is still the current content or a candidate or history entry; sync finishes within a few passes; and nothing
permanently deleted or undone comes back.

Not covered: attachment bytes, PDF and Readwise material, the HTTP and encryption layers, native bridges, and random
membership changes (leave, overwrite, member expiry, a fourth device).

## Run

```bash
node scripts/with-resource-gate.mjs node-heavy -- npm run test:sqlite:electron -- electron/sync/syncSimulator.integration.test.ts
```

Locally the simulator runs 2 seeds; with `CI` set it runs seeds 1-30.

| Variable | Effect |
|---|---|
| `FOLIOLE_SYNC_SIM_SEED=17` | replay one seed |
| `FOLIOLE_SYNC_SIM_SEEDS=1-200` or `5,9` | run chosen seeds (200 take about 3 minutes) |
| `FOLIOLE_SYNC_SIM_STEPS=60` | steps per seed (default 40) |
| `FOLIOLE_SYNC_SIM_TRACE=1` | print every step, also for passing seeds |

A failure prints the seed, the broken invariant, every step and the replay command.

## A sync bug got through

First write one sentence on why these tests missed it, then close that gap:

- **Missing material** (a kind of content breaks on sync): add it to
  `electron/database/syncEdgeLibrarySeed.testSupport.ts`, run `node scripts/database/generate-sync-edge-library.mjs`,
  and commit the regenerated fixture.
- **Missing operation** (something a user or device does): add a step to `syncSimulatorOps.testSupport.ts` or
  `syncSimulatorReadingOps.testSupport.ts`. A step only picks what the device's own library allows, as the UI would,
  and calls the production write path (`syncSimulatorActions.testSupport.ts` and the desktop and phone files).
- **Missing invariant** (devices end up wrong without any check noticing): add it to
  `syncSimulatorInvariants.testSupport.ts`.
- **A sequence random seeds practically never produce**: add a fixed sequence to
  `syncSimulatorScenarios.testSupport.ts` and register it in `syncSimulator.integration.test.ts`.

Then revert the fix and confirm the new check fails. A seed number is only good for replaying: changing any operation
or weight changes what every seed does, so keep a regression as a fixed sequence, not as a seed.

After adding an operation, check that it actually runs (`FOLIOLE_SYNC_SIM_TRACE=1`). A step whose precondition is
never met passes silently and leaves its invariant inert.

## Known defects

`syncSimulatorKnownDefects.testSupport.ts` lets through only the objects an unfixed product defect strands, and a
fixed sequence states each defect as it behaves today. The fix makes that sequence fail: rewrite it to require
convergence and delete the allowance. None is open now.

## New test files

Register a new SQLite test in `scripts/native-sqlite-sync-tests.mjs`, and a slow one in `HEAVY_SYNC_TESTS` in
`scripts/run-desktop-electron-test-bucket.mjs`. Files that import companion sources are type-checked by
`tsconfig.desktop-test-sync.json`, not by `electron/tsconfig.json`.
