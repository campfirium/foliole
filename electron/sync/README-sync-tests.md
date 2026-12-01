# Sync tests without devices

Two tests drive production sync code between in-process libraries (real SQLite files, in-memory transport):

- `syncEdgeLibrary.integration.test.ts` syncs a frozen library of awkward content between desktops and a phone.
- `syncSimulator.integration.test.ts` lets two computers and two phones (one outside the group at the start) act, sync,
  join (merge, use-group, overwrite), leave and remove each other in a seeded random order, then runs fixed sequences.

Once a sync has settled, four things must hold: every device has the same inventory and user-visible content; every
edit is still the current content or a candidate or history entry; sync finishes within a few passes; and nothing
permanently deleted or undone comes back.

Content includes what is not a node: workspace settings (search synonyms, Readwise setup, review retention), Topic
daily counts, import records, and the member order of Dives, manual indexes and hand-sorted folders. Computers and
phones are read with the same queries (`syncSimulatorStateInvariants.testSupport.ts`). Computers edit synonyms,
Readwise setup and lists; phones have no such write path. What a merge must keep or discard is in fixed sequences
(`syncSimulatorStateScenarios.testSupport.ts`), since devices can agree on a wrong value.

Joining by merging only adds, which the four checks cannot tell (Trash and history count as kept there, and permanently
deleted ids are skipped). A second seeded run has the devices work together, one work apart, then merge it back, and
requires every title, edit and review that was visible on it or in the group to stay visible on every member, under any
id (`syncSimulatorMergeCheck.testSupport.ts`). What the joining device trashed while the group left it alone may stay in
Trash; the outsider phone gets notes of its own first; clocks stay true. No overwrite happens in these runs, so what
needs one is a fixed sequence (`syncSimulatorMergeKeepScenarios.testSupport.ts`).

History is collected where the apps collect it, around a round and when answering one, and random runs let days pass so
that it happens (`syncSimulatorHistory.testSupport.ts`). A round that leaves no difference must also leave no reading,
review, text choice, order or version body of a permanently deleted node. Each seed ends by removing devices that left,
letting three days pass, syncing and collecting: every deletion and merge record the group line passed must be gone.
A merging device adds back a node it still holds once the group has forgotten that it was deleted. Body-part
deletions, which collection keeps on purpose, are not in these libraries.

Membership checks: no join, overwrite or restore stays unfinished, members list each other, and a device that is out
is no longer listed except where it left without telling. Edits only an outside device holds are not required.

Not covered: external documents, watched folders, sources read in place, Daily Flow, view and open state, changing
index sources on a phone, attachment bytes, the HTTP and encryption layers, native bridges, and member expiry at random times (a fixed
sequence covers it).

## Run

```bash
node scripts/with-resource-gate.mjs node-heavy -- npm run test:sqlite:electron -- electron/sync/syncSimulator.integration.test.ts
```

Locally the simulator runs 2 seeds; with `CI` set it runs seeds 1-30.

| Variable | Effect |
|---|---|
| `FOLIOLE_SYNC_SIM_SEED=17` | replay one seed |
| `FOLIOLE_SYNC_SIM_SEEDS=1-200` or `5,9` | run chosen seeds (60 take about 8 minutes) |
| `FOLIOLE_SYNC_SIM_STEPS=60` | steps per seed (default 40) |
| `FOLIOLE_SYNC_SIM_TRACE=1` | print every step, also for passing seeds |

A failure prints the seed, the broken invariant, every step and the replay command.

## A sync bug got through

First write one sentence on why these tests missed it, then close that gap:

- **Missing material** (a kind of content breaks on sync): add it to
  `electron/database/syncEdgeLibrarySeed.testSupport.ts`, run `node scripts/database/generate-sync-edge-library.mjs`,
  and commit the regenerated fixture.
- **Missing operation** (something a user or device does): add a step to `syncSimulatorOps.testSupport.ts`,
  `syncSimulatorReadingOps.testSupport.ts` or `syncSimulatorStateOps.testSupport.ts`. A step only picks what the device's own library allows, as the UI would,
  and calls the production write path (`syncSimulatorActions.testSupport.ts` and the desktop and phone files).
  Membership steps are in `syncSimulatorMembership.testSupport.ts`; a phone still receiving from a computer that left
  gives up before the final rounds, as its user would. The member-state exchange repeats the inner steps of
  the HTTP handlers in `syncSimulatorMembers.testSupport.ts`, so a change to those handlers must be copied there.
- **Missing invariant** (devices end up wrong without any check noticing): add it to
  `syncSimulatorInvariants.testSupport.ts`.
- **A sequence random seeds practically never produce**: add a fixed sequence to
  `syncSimulatorScenarios.testSupport.ts` (membership: `syncSimulatorMemberScenarios.testSupport.ts`; collection:
  `syncSimulatorHistoryScenarios.testSupport.ts`) and register it in `syncSimulator.integration.test.ts`.

Then revert the fix and confirm the new check fails. A seed number is only good for replaying: changing any operation
or weight changes what every seed does, so keep a regression as a fixed sequence, not as a seed.

After adding an operation, check that it actually runs (`FOLIOLE_SYNC_SIM_TRACE=1`). A step whose precondition is
never met passes silently and leaves its invariant inert.

## Known defects

A fixed sequence states each unfixed product defect as it behaves today. The fix makes that sequence fail: rewrite it
to require convergence and delete its allowance — an object exemption in `syncSimulatorKnownDefects.testSupport.ts`
or a condition that keeps random steps from reaching the defect. Open:

- A phone refuses a merged or moved highlight or cloze for good (object exemption;
  `syncSimulatorAnchorScenarios.testSupport.ts`). The next three are in `syncSimulatorDefectScenarios.testSupport.ts`.
- A device that merged in ignores an overwrite published within 10 minutes of its merge (random overwrite joins wait).
- A phone can reclaim its own permanent deletion of old trash before sending it (that one deletion is let go).
- A fast phone keeps the computer it joined through as a member after it left (random departures wait).

## New test files

Register a new SQLite test in `scripts/native-sqlite-sync-tests.mjs`, and a slow one in `HEAVY_SYNC_TESTS` in
`scripts/run-desktop-electron-test-bucket.mjs`. Files that import companion sources are type-checked by
`tsconfig.desktop-test-sync.json`, not by `electron/tsconfig.json`.
