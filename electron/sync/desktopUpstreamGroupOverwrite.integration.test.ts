// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';

import { buildDesktopFramedSyncFixture, createDesktopFramedSyncTwoProcessFixture,
  type DesktopFramedSyncFixtureProcess } from './desktopFramedSyncTwoProcess.testSupport.js';

let buildRoot: string;
let script: string;
beforeAll(async () => {
  buildRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-upstream-overwrite-build-'));
  script = path.join(buildRoot, 'fixture.mjs');
  await buildDesktopFramedSyncFixture(script, true);
});
afterAll(async () => { if (buildRoot) await fs.rm(buildRoot, { recursive: true, force: true }); });

type Desktop = { process: DesktopFramedSyncFixtureProcess; databasePath: string; deviceId: string; origin: string };
type Ranked = [Desktop, Desktop, Desktop];

const byWireId = (a: Desktop, b: Desktop) => (syncWireDeviceId(a.deviceId) < syncWireDeviceId(b.deviceId) ? -1 : 1);

/** Three linked desktops, ranked from the highest wire device ID (the root) downward. */
async function withDesktops(run: (ranked: Ranked) => Promise<void>) {
  const fixture = await createDesktopFramedSyncTwoProcessFixture(script, true, true);
  const third = await fixture.startThird();
  const desktops: Desktop[] = [{ process: fixture.left, ...fixture.leftSnapshot }, { process: fixture.right, ...fixture.rightSnapshot },
    { process: third.process, ...third.snapshot }];
  try {
    for (const desktop of desktops) {
      await desktop.process.seed({ nodeId: 'node-0', title: 'node-0', content: 'Initial' });
      await desktop.process.invoke('activation_start');
    }
    for (const desktop of desktops) {
      for (const peer of [...desktops].sort(byWireId)) {
        if (peer !== desktop) await desktop.process.invoke('activation_found', { origin: peer.origin });
      }
    }
    await run([...desktops].sort(byWireId).reverse() as Ranked);
  } finally {
    await Promise.allSettled(desktops.map(desktop => desktop.process.close()));
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
}

function query(desktop: Desktop, sql: string, ...args: unknown[]) {
  const db = new Database(desktop.databasePath, { readonly: true, fileMustExist: true });
  try { return db.prepare(sql).pluck().get(...args); } finally { db.close(); }
}

const restoreId = 'group-overwrite';
const sessions = (desktop: Desktop) => desktop.process.invoke('activation_peer_sessions');

async function overwriteGroupFrom(source: Desktop) {
  await source.process.invoke('local_content_edit', { nodeId: 'node-0', content: 'Overwritten', hostName: source.deviceId,
    baseVersionId: query(source, "SELECT current_version_id FROM nodes WHERE id = 'node-0'"),
    versionId: 'node-0-overwritten', updatedAt: new Date().toISOString() });
  await source.process.invoke('publish_identity_restore', { mode: 'restore', restoreId,
    peerOrigin: source.origin, peerDeviceId: source.deviceId });
  // The application announces the restored library to its group right away.
  await source.process.invoke('activation_mutation').catch(() => undefined);
}

async function expectReceived(desktop: Desktop) {
  await expect.poll(() => query(desktop, 'SELECT applied_at IS NOT NULL FROM sync_group_restore_events WHERE restore_id = ?', restoreId),
    { timeout: 45_000, interval: 100 }).toBe(1);
  expect(query(desktop, "SELECT content FROM nodes WHERE id = 'node-0'")).toBe('Overwritten');
}

it('receives a group overwrite from the desktop that made it while a caught-up desktop outranks it', { meta: { calibratedMs: 120_000 }, timeout: 240_000 }, async () => {
  // The source ranks below the pending desktop, so falling back to the next higher desktop never reaches it.
  await withDesktops(async ([caughtUp, pending, source]) => {
    await pending.process.invoke('activation_stop');
    await source.process.invoke('activation_foreground', { foreground: true });
    await expect.poll(() => sessions(caughtUp), { timeout: 30_000 }).toEqual([source.deviceId]);
    await overwriteGroupFrom(source);
    await expectReceived(caughtUp);
    await source.process.invoke('activation_foreground', { foreground: false });
    await expect.poll(async () => [await sessions(caughtUp), await sessions(source)], { timeout: 30_000 })
      .toEqual([[], [caughtUp.deviceId]]);

    await pending.process.invoke('activation_start');
    // These wait for a completed ordinary round, which cannot happen before the overwrite is received.
    for (const peer of [caughtUp, source]) {
      await pending.process.invoke('activation_found', { origin: peer.origin }).catch(() => undefined);
    }
    await expectReceived(pending);
    // Ordinary sync resumes under the higher desktop, which refused this one while the overwrite was unreceived.
    await caughtUp.process.invoke('local_content_edit', { nodeId: 'node-0', content: 'After the overwrite', hostName: caughtUp.deviceId,
      baseVersionId: query(caughtUp, "SELECT current_version_id FROM nodes WHERE id = 'node-0'"),
      versionId: 'node-0-after', updatedAt: new Date().toISOString() });
    await expect.poll(() => query(pending, "SELECT content FROM nodes WHERE id = 'node-0'"), { timeout: 30_000, interval: 200 })
      .toBe('After the overwrite');
    expect(await sessions(pending)).toEqual([caughtUp.deviceId]);
  });
});

it('spreads a group overwrite made on a lower-ranked desktop while all three stay online', { meta: { calibratedMs: 120_000 }, timeout: 240_000 }, async () => {
  await withDesktops(async ([root, source, other]) => {
    await expect.poll(async () => [await sessions(root), await sessions(source), await sessions(other)], { timeout: 30_000 })
      .toEqual([[], [root.deviceId], [root.deviceId]]);
    await overwriteGroupFrom(source);
    await expectReceived(root);
    await expectReceived(other);
  });
});
