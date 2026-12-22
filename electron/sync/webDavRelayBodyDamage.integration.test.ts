// @vitest-environment node
import { expect, it } from 'vitest';

import { webDavRelayStatus } from '../../lib/core/sync/webDavRelayPublication.js';

import { createDesktopWebDavRelayHttp } from './desktopWebDavRelayHttp.js';
import { edit, stats, text, withRelayPeers } from './webDavRelayBodyRound.testSupport.js';

const damage: [string, string, (bytes: Buffer) => Buffer][] = [
  ['truncated', 'framed_sync_frame_body_truncated', bytes => bytes.subarray(0, bytes.length >> 1)],
  ['altered', 'frame_authentication_failed', bytes => {
    const altered = Buffer.from(bytes);
    altered[altered.length >> 1]! ^= 1;
    return altered;
  }]
];

it.each(damage)('receives later packets and sends local text past a packet %s on the server', async (_, error, alter) => {
  const published: string[] = [];
  await withRelayPeers(async ({ source, target, scope, sync }) => {
    await edit(source, 'broken', 'Damaged on the server');
    await sync(source);
    await edit(source, 'healthy', 'Published after the damaged packet');
    await sync(source);
    const packet = new URL(published[0]!, (await scope(source)).outgoing);
    const original = await download(packet);
    await upload(packet, alter(original));

    await edit(target, 'phone', 'Written on the phone');
    await expect(sync(target)).rejects.toThrow(error);
    target.reopen();
    expect(await text(target, 'healthy')).toBe('Published after the damaged packet');
    expect(await text(target, 'broken')).toBeUndefined();
    await sync(source);
    expect(await text(source, 'phone')).toBe('Written on the phone');

    // The packet stays reported, not written off, so an intact copy still arrives.
    await upload(packet, original);
    await sync(target);
    expect(await text(target, 'broken')).toBe('Damaged on the server');
    expect(await sync(target)).toMatchObject({ applied: 0 });
  }, recordMoves(published));
});

it('receives later packets and sends local text past an object this device cannot apply', async () => {
  await withRelayPeers(async ({ source, target, sync }) => {
    await edit(source, 'broken', 'Cannot be applied');
    await sync(source);
    await edit(source, 'healthy', 'Published after the failing object');
    await sync(source);
    await target.db.run(`CREATE TEMP TRIGGER reject_node BEFORE INSERT ON nodes WHEN NEW.id = 'broken'
      BEGIN SELECT RAISE(ABORT, 'test_object_rejected'); END`);
    await edit(target, 'phone', 'Written on the phone');
    await expect(sync(target)).rejects.toThrow('test_object_rejected');
    expect(await text(target, 'healthy')).toBe('Published after the failing object');
    await sync(source);
    expect(await text(source, 'phone')).toBe('Written on the phone');
    target.reopen();
    await sync(target);
    expect(await text(target, 'broken')).toBe('Cannot be applied');
  });
});

function recordMoves(published: string[]): NonNullable<Parameters<typeof withRelayPeers>[1]> {
  return (_, request) => {
    if (request.method === 'MOVE') published.push(new URL(request.headers.destination as string).pathname);
    return false;
  };
}

const download = (url: URL) => createDesktopWebDavRelayHttp(stats())(url, { method: 'GET' }, async (_, body) => {
  const chunks = [];
  for await (const chunk of body) chunks.push(chunk);
  return Buffer.concat(chunks);
});

const upload = (url: URL, bytes: Buffer) => createDesktopWebDavRelayHttp(stats())(url, { method: 'PUT',
  body: { bytes: bytes.length, async *chunks() { yield bytes; } } }, webDavRelayStatus);
