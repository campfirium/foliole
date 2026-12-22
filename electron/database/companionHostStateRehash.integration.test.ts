// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';

import { bootstrapCompanionDatabase } from '../../lib/core/database/companionDatabaseLifecycle.js';
import { computeSyncContentHash } from '../../lib/core/database/syncState.js';
import {
  buildCanonicalExternalDocumentPayload,
  buildCanonicalExternalFolderPayload
} from '../../lib/core/sync/canonicalExternalResourcePayload.js';
import { buildCanonicalSettingSyncPayload } from '../../lib/core/sync/canonicalPrivateStatePayload.js';
import type { DbPort } from '../../lib/core/sync/dbPort.js';
import { applySyncObjectsWithDbPort } from '../../lib/core/sync/syncObjectApplyExecutor.js';
import { COMPANION_DATABASE_VERSION } from '../../lib/platform/nativeCompanionContract.js';
import type { NativeSyncObjectRecord } from '../../lib/platform/nativeSyncContract.js';

import { createBetterSqliteDbPort } from './betterSqliteDbPort.js';

const closers: Array<() => void> = [];
afterEach(() => { for (const close of closers.splice(0)) close(); });

const NOW = '2026-12-22T00:00:00.000Z';

function record(type: 'external_document' | 'external_folder' | 'setting', id: string, payload: object) {
  return { content_hash: computeSyncContentHash(type, payload as never), deleted_at: null, object_id: id,
    object_type: type, payload_json: JSON.stringify(payload), updated_at: NOW } as NativeSyncObjectRecord;
}

/** Objects with the hashes a computer gives them. */
function desktopObjects(documents: number) {
  const folder = (id: string, extra: object) => record('external_folder', id, buildCanonicalExternalFolderPayload({
    attachment_mode: 'document_relative', excluded_dirs_json: '[]', host_name: 'Mac', host_platform: 'darwin',
    id, source_ref: `source-${id}`, ...extra }));
  return [
    record('setting', 'user_space:windows:desktop:*:review_scheduler_settings', buildCanonicalSettingSyncPayload({
      form_factor: 'desktop', host_name: '*', key: 'review_scheduler_settings', platform: 'windows', scope: 'user_space',
      value_json: '{"desiredRetention":0.9}' })),
    folder('plain', {}),
    folder('owned', { folder_path: '/Users/me/Notes é', owner_device_identity_key: 'mac-key' }),
    ...Array.from({ length: documents }, (_, index) => record('external_document', `plain:${index}.md`,
      buildCanonicalExternalDocumentPayload({ body_blob_hash: null, content_hash: `hash-${index}`,
        document_id: `plain:${index}.md`, extension: '.md', file_name: `${index}.md`, folder_id: 'plain',
        reference_json: null, reference_kind: 'local_path', relative_path: `${index}.md`, title: `标题 ${index}` })))
  ];
}

async function phone(documents: number) {
  fs.mkdirSync(path.resolve('.tmp/artifacts'), { recursive: true });
  const root = fs.mkdtempSync(path.resolve('.tmp/artifacts/companion-rehash-'));
  const sqlite = new Database(path.join(root, 'library.db'));
  closers.push(() => { sqlite.close(); fs.rmSync(root, { force: true, recursive: true }); });
  const db = createBetterSqliteDbPort(sqlite);
  const launch = async (host = 'Phone', port: DbPort = db) => bootstrapCompanionDatabase(port, {
    allowCreate: !sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = 'companion_meta'").get(), expectedHostName: host, now: NOW });
  await launch();
  const objects = desktopObjects(documents);
  expect(await applySyncObjectsWithDbPort(db, objects, { onSkippedRecord: (_, reason) => { throw reason; } }))
    .toEqual(objects.map(object => `${object.object_type}:${object.object_id}`));
  sqlite.prepare('UPDATE sync_object_state SET sync_dirty = 0').run();
  const states = () => sqlite.prepare(`SELECT object_type, object_id, content_hash, state_seq, sync_dirty
    FROM sync_object_state ORDER BY object_type, object_id`).all();
  return { db, launch, sqlite, states };
}

function countingWrites(db: DbPort, count: { writes: number }): DbPort {
  const wrap = (port: DbPort): DbPort => ({ ...port,
    run: (sql, params) => { count.writes += 1; return port.run(sql, params); },
    transaction: task => port.transaction(tx => task(wrap(tx))) });
  return wrap(db);
}

it('recomputes the same hashes a computer computed, so an upgrade queues nothing for sending', async () => {
  const { launch, sqlite, states } = await phone(3);
  const before = states();
  expect(before).toHaveLength(6);
  sqlite.pragma(`user_version = ${COMPANION_DATABASE_VERSION - 1}`);
  await launch();
  expect(states()).toEqual(before);
});

it('writes no more on a plain relaunch of a large library than of a small one', async () => {
  const relaunchWrites = async (documents: number) => {
    const { db, launch, states } = await phone(documents);
    const before = states();
    const count = { writes: 0 };
    await launch('Phone', countingWrites(db, count));
    expect(states()).toEqual(before);
    return count.writes;
  };
  expect(await relaunchWrites(200)).toBe(await relaunchWrites(5));
});

it('still repairs hashes after an upgrade and after the device is renamed', async () => {
  const { launch, sqlite } = await phone(1);
  const hash = () => sqlite.prepare("SELECT content_hash FROM sync_object_state WHERE object_type = 'external_document'").pluck().get();
  const right = hash();
  const damage = () => sqlite.prepare("UPDATE sync_object_state SET content_hash = 'stale' WHERE object_type = 'external_document'").run();
  damage();
  sqlite.pragma(`user_version = ${COMPANION_DATABASE_VERSION - 1}`);
  await launch();
  expect(hash()).toBe(right);
  damage();
  await launch('Renamed');
  expect(hash()).toBe(right);
});
