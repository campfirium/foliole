// @vitest-environment node
// What LAN sync carries beside node bodies and review grades must also reach the other device through WebDAV alone.
// Each case writes through the computer's production paths and reads the phone's library after DAV rounds only.
import { expect, it, vi } from 'vitest';

vi.mock('../ipc/paths.js', async () => {
  const { desktopRuntime: runtime } = await import('./syncDesktopRuntime.testSupport.js');
  return { resolveAppPaths: () => ({
    app_cache_dir: `${runtime.appRoot}/cache`, app_config_dir: `${runtime.appRoot}/config`,
    app_data_dir: `${runtime.appRoot}/app-data`, app_log_dir: `${runtime.appRoot}/logs`,
    documents_dir: `${runtime.appRoot}/Documents`
  }) };
});
vi.mock('./companionLanPayloads.js', async (importOriginal) => {
  const { desktopRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  return { ...(await importOriginal<typeof import('./companionLanPayloads.js')>()), resolveDesktopHostName: () => desktopRuntime.hostName };
});
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true }, registerPlugin: vi.fn(() => ({})) }));

import { replaceNodeOrder } from '../../lib/core/database/nodeOrderMutations.js';
import { compareFramedSyncInventories } from '../../lib/core/sync/framedSyncInventory.js';
import { readFramedSyncInventory } from '../../lib/core/sync/framedSyncInventoryRead.js';
import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor.js';
import { openDatabaseConnection } from '../database/connection.js';
import { flushAllDirtyNodeSyncVersions } from '../database/nodeMutations.js';
import { saveNodeReadingState } from '../database/nodeReadingState.js';
import { recordDesktopReadingResume } from '../database/readingResume.js';
import type { RestorePeer } from '../database/requestSyncRestoreRecovery.testSupport.js';
import { textBranch } from '../database/topicTextState.testSupport.js';
import { saveReviewSchedulerSettings } from '../reviewSchedulerSettings.js';

import { asDesktop, closeDesktopLibrary } from './syncDesktopSwitch.testSupport.js';
import { edit, stats, withRelayPeers } from './webDavRelayBodyRound.testSupport.js';

type Fixture = Parameters<Parameters<typeof withRelayPeers>[0]>[0];

const AT = '2026-12-26T02:00:00.000Z';
const LATER = '2026-12-29T02:00:00.000Z';

/** Two topics reach the phone first, so later state changes travel without a new body. */
async function withSharedTopics(run: (fixture: Fixture) => Promise<void>) {
  await withRelayPeers(async fixture => {
    await edit(fixture.source, 'alpha', 'Alpha body');
    await edit(fixture.source, 'beta', 'Beta body');
    await deliver(fixture);
    try { await run(fixture); } finally { await closeDesktopLibrary(); }
  });
}

async function deliver({ source, target, sync }: Fixture) {
  await sync(source);
  await sync(target);
}

const onComputer = (peer: RestorePeer, write: () => void) =>
  asDesktop(peer, () => { write(); flushAllDirtyNodeSyncVersions(); });

const reading = (state: 'active' | 'dismissed', nextAt: string) => ({ intervalDurationMs: 259_200_000,
  intervalGrowthFactor: 1.3, lastHandledAt: AT, nextAt, priority: 3, readingPosition: 0, repetitionCount: 1, state });

const phoneReading = (phone: RestorePeer, nodeId: string) => phone.sqlite
  .prepare('SELECT state, next_at FROM node_reading WHERE node_id = ?').get(nodeId);

it('delivers a postponed reading schedule', async () => {
  await withSharedTopics(async fixture => {
    await onComputer(fixture.source, () => saveNodeReadingState(
      { nodeId: 'alpha', reading: reading('active', LATER), updatedAt: AT }));
    await deliver(fixture);
    expect(phoneReading(fixture.target, 'alpha')).toEqual({ state: 'active', next_at: LATER });
  });
});

it('delivers Dismiss', async () => {
  await withSharedTopics(async fixture => {
    await onComputer(fixture.source, () => saveNodeReadingState(
      { nodeId: 'alpha', reading: reading('dismissed', AT), updatedAt: AT }));
    await deliver(fixture);
    expect(phoneReading(fixture.target, 'alpha')).toEqual({ state: 'dismissed', next_at: AT });
  });
});

it('delivers the reading position', async () => {
  await withSharedTopics(async fixture => {
    await onComputer(fixture.source, () => {
      const { driver } = openDatabaseConnection();
      const hash = driver.queryOne<{ hash: string }>('SELECT body_blob_hash AS hash FROM nodes WHERE id = ?', ['alpha'])!.hash;
      recordDesktopReadingResume(driver, { nodeId: 'alpha', contentHash: hash, offset: 3, hostName: 'mac', updatedAt: AT });
    });
    const saved = (peer: RestorePeer) => peer.sqlite.prepare(
      "SELECT content_hash FROM sync_object_state WHERE object_type = 'node_reading_resume' AND object_id = 'alpha'")
      .pluck().get();
    expect(saved(fixture.source)).toBeDefined();
    await deliver(fixture);
    expect(saved(fixture.target)).toBe(saved(fixture.source));
  });
});

it('delivers a manual order', async () => {
  await withSharedTopics(async fixture => {
    const order = (peer: RestorePeer) => peer.sqlite.prepare(`SELECT content_hash FROM sync_object_state
      WHERE object_type = 'parent_child_order' ORDER BY object_id`).pluck().all();
    await onComputer(fixture.source, () => replaceNodeOrder(openDatabaseConnection().driver, ['beta', 'alpha']));
    await deliver(fixture);
    expect(order(fixture.target)).toEqual(order(fixture.source));
  });
});

it('delivers a setting that travels with the library', async () => {
  await withSharedTopics(async fixture => {
    await onComputer(fixture.source, () => { saveReviewSchedulerSettings({ desiredRetention: 0.85, updatedAt: AT }); });
    await deliver(fixture);
    const value = fixture.target.sqlite.prepare(
      "SELECT value_json FROM setting_records WHERE key = 'review_scheduler_settings'").pluck().get() as string | undefined;
    expect(value && JSON.parse(value)).toMatchObject({ desiredRetention: 0.85 });
  });
});

/** Every object LAN sync would still move between the two libraries. */
async function lanDifferences(source: RestorePeer, target: RestorePeer) {
  const [local, remote] = [await readFramedSyncInventory(source.db), await readFramedSyncInventory(target.db)];
  return compareFramedSyncInventories({ local, remote }).map(value => `${value.direction} ${value.objectType} ${value.globalId}`);
}

const changeEverything = () => {
  const { driver } = openDatabaseConnection();
  saveNodeReadingState({ nodeId: 'alpha', reading: reading('active', LATER), updatedAt: AT });
  replaceNodeOrder(driver, ['beta', 'alpha']);
  saveReviewSchedulerSettings({ desiredRetention: 0.85, updatedAt: AT });
};

it('leaves LAN sync nothing to carry and goes quiet after one echo', async () => {
  await withSharedTopics(async fixture => {
    const { source, target, sync } = fixture;
    await onComputer(source, changeEverything);
    await deliver(fixture);
    await deliver(fixture);
    expect(await lanDifferences(source, target)).toEqual([]);
    expect(await sync(source)).toMatchObject({ published: 0, applied: 0 });
    expect(await sync(target)).toMatchObject({ published: 0, applied: 0 });
  });
});

it('sends a reading change without sending the text again', async () => {
  await withSharedTopics(async fixture => {
    // Random text, so compression cannot hide a body that travelled again.
    const body = Array.from({ length: 4000 }, () => crypto.randomUUID()).join(' ');
    await edit(fixture.source, 'long', body);
    await deliver(fixture);
    await deliver(fixture);
    await onComputer(fixture.source, () => saveNodeReadingState(
      { nodeId: 'long', reading: reading('active', LATER), updatedAt: AT }));
    const sent = stats();
    await fixture.sync(fixture.source, sent);
    expect(sent.uploadedBytes).toBeGreaterThan(0);
    expect(sent.uploadedBytes).toBeLessThan(20_000);
    await fixture.sync(fixture.target);
    expect(phoneReading(fixture.target, 'long')).toEqual({ state: 'active', next_at: LATER });
  });
});

it('sends the states an outbox from the previous version had already passed, once', async () => {
  await withSharedTopics(async fixture => {
    const { source, target, sync } = fixture;
    await onComputer(source, changeEverything);
    // What that version left behind: a cursor past every change, with no record of relayed states.
    source.sqlite.prepare(`UPDATE sync_group_metadata SET value = json_object('sequence',
      (SELECT high_water FROM sync_state_sequence), 'packet', NULL) WHERE key LIKE 'webdav_relay_body:%:outbox'`).run();
    await deliver(fixture);
    expect(phoneReading(target, 'alpha')).toEqual({ state: 'active', next_at: LATER });
    await deliver(fixture);
    expect(await lanDifferences(source, target)).toEqual([]);
    expect(await sync(source)).toMatchObject({ published: 0 });
  });
});

it('delivers a position recorded before the text of a new topic changed again', async () => {
  await withSharedTopics(async fixture => {
    const { source, target } = fixture;
    await edit(source, 'fresh', 'Fresh body');
    await onComputer(source, () => {
      const { driver } = openDatabaseConnection();
      const hash = driver.queryOne<{ hash: string }>('SELECT body_blob_hash AS hash FROM nodes WHERE id = ?', ['fresh'])!.hash;
      recordDesktopReadingResume(driver, { nodeId: 'fresh', contentHash: hash, offset: 2, hostName: 'mac', updatedAt: AT });
    });
    const edited = textBranch('fresh-second', 'Fresh body, edited', textBranch('fresh-version', 'Fresh body'));
    await applySyncNodesWithDbPort(source.db, [{ ...edited, object_id: 'fresh', snapshot: { ...edited.snapshot, id: 'fresh' } }],
      { operation: 'local_mutation' });
    await deliver(fixture);
    expect(await lanDifferences(source, target)).toEqual([]);
  });
});
