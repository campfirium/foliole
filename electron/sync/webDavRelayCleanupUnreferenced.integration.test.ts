// @vitest-environment node
import { rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { expect, it } from 'vitest';

import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor.js';
import { loadCurrentSyncNodeRecord } from '../../lib/core/sync/syncNodeGraph.js';
import { webDavRelayStatus } from '../../lib/core/sync/webDavRelayPublication.js';
import { textBranch } from '../database/topicTextState.testSupport.js';

import { edit, relayFixture, storageKey } from './webDavRelayAttachmentFixture.testSupport.js';

type Fixture = Awaited<ReturnType<typeof relayFixture>>;

it.each([
  ['sender', [0]], ['receiver', [1]], ['both devices', [0, 1]]
] as const)('deletes a collection after its attachment lost its last topic and was cleaned up on %s', async (_, cleaned) => {
  const fixture = await relayFixture();
  try {
    const { key, collection } = await publishAttachment(fixture);
    await fixture.sync(fixture.peers[1]);
    await replaceBody(fixture, 'The image is gone.');
    // Attachment cleanup and PDF compression delete the file once no topic refers to it.
    for (const index of cleaned) await rm(path.join(fixture.peers[index].assets, key));

    expect(await fixture.lan()).toMatchObject({ complete: true, attachments: { pending: 0 } });
    expect(await exists(fixture, collection)).toBe(false);
  } finally { await fixture.close(); }
});

it('deletes a collection whose attachment was dropped before the other device ever received it', async () => {
  const fixture = await relayFixture();
  try {
    const { key, collection } = await publishAttachment(fixture);
    await replaceBody(fixture, 'The image is gone.');
    expect(await fixture.lan()).toMatchObject({ complete: true, attachments: { pending: 0 } });
    await expect(stat(path.join(fixture.peers[1].assets, key))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await exists(fixture, collection)).toBe(false);
  } finally { await fixture.close(); }
});

it('keeps a collection while a conflicting text still offers its missing attachment', async () => {
  const fixture = await relayFixture();
  try {
    const { key, collection } = await publishAttachment(fixture);
    await fixture.sync(fixture.peers[1]);
    await replaceBody(fixture, 'The image is gone.');
    expect(await fixture.lan(false)).toMatchObject({ complete: true });
    const { peer, assets } = fixture.peers[1];
    const now = new Date().toISOString();
    await peer.db.run(`INSERT INTO node_text_alternatives (alternative_id, node_id, source_version_id, body_text,
      source_host_name, created_at, status, updated_at) VALUES ('kept', 'article', 'article', ?, 'phone', ?, 'available', ?)`,
    [`![image](asset://${key})`, now, now]);
    await rm(path.join(assets, key));
    await fixture.lan();
    expect(await exists(fixture, collection)).toBe(true);
  } finally { await fixture.close(); }
});

async function publishAttachment(fixture: Fixture) {
  const [source] = fixture.peers;
  const bytes = Buffer.from('Image that loses its last topic');
  const key = storageKey(bytes);
  await writeFile(path.join(source.assets, key), bytes);
  await edit(source.peer, [key], 'article');
  expect(await fixture.sync(source)).toMatchObject({ published: 2 });
  return { key, collection: (await fixture.scope(source.peer))!.outgoing };
}

async function replaceBody(fixture: Fixture, body: string) {
  const { db } = fixture.peers[0].peer;
  const update = textBranch('article-without-image', body, (await loadCurrentSyncNodeRecord(db, 'article'))!);
  await applySyncNodesWithDbPort(db, [{ ...update, object_id: 'article',
    snapshot: { ...update.snapshot, id: 'article' } }], { operation: 'local_mutation' });
}

async function exists(fixture: Fixture, collection: URL) {
  return await fixture.request(collection, { method: 'PROPFIND', headers: { Depth: '0' } }, webDavRelayStatus) === 207;
}
