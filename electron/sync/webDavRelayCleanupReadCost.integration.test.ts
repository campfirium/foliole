// @vitest-environment node
import { promises as fs } from 'node:fs';
import path from 'node:path';

import { expect, it, vi } from 'vitest';

import { ATTACHMENT_BLOCK_BYTES } from '../../lib/core/sync/attachmentBlockReceiver.js';
import { webDavRelayStatus } from '../../lib/core/sync/webDavRelayPublication.js';

import { edit, relayFixture, storageKey } from './webDavRelayAttachmentFixture.testSupport.js';

it('reads a relayed attachment at most once per device while cleaning up its collection', async () => {
  const fixture = await relayFixture();
  const [source, target] = fixture.peers;
  try {
    const bytes = Buffer.alloc(3 * ATTACHMENT_BLOCK_BYTES + 7, 'relayed attachment');
    const key = storageKey(bytes);
    await fs.writeFile(path.join(source.assets, key), bytes);
    await edit(source.peer, [key], 'article');
    await fixture.sync(source);
    await fixture.sync(target);
    const collection = (await fixture.scope(source.peer))!.outgoing;

    const reads = countReads(key);
    try { expect(await fixture.lan()).toMatchObject({ complete: true, attachments: { pending: 0 } }); }
    finally { reads.stop(); }

    expect(await fixture.request(collection, { method: 'PROPFIND', headers: { Depth: '0' } }, webDavRelayStatus)).toBe(404);
    for (const { assets } of fixture.peers) {
      expect(reads.bytes(path.join(assets, key))).toBeLessThanOrEqual(bytes.length);
    }
  } finally { await fixture.close(); }
});

function countReads(key: string) {
  const counts = new Map<string, number>();
  const open = fs.open.bind(fs);
  const spy = vi.spyOn(fs, 'open').mockImplementation(async (...args) => {
    const handle = await open(...args);
    const file = String(args[0]);
    if (!file.endsWith(key)) return handle;
    counts.set(file, counts.get(file) ?? 0);
    const read = handle.read.bind(handle);
    handle.read = (async (...input: Parameters<typeof read>) => {
      const result = await read(...input);
      counts.set(file, counts.get(file)! + result.bytesRead);
      return result;
    }) as typeof handle.read;
    return handle;
  });
  return {
    stop: () => spy.mockRestore(),
    bytes(file: string) {
      const read = counts.get(file);
      if (read === undefined) throw new Error(`cleanup never opened ${file}`);
      return read;
    }
  };
}
