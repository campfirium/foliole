// @vitest-environment node
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { expect, it } from 'vitest';

import { WEB_DAV_ATTACHMENT_MIB, type WebDavAttachmentPolicy } from '../../lib/platform/webDavRelayContract.js';

import { edit, relayFixture, storageKey } from './webDavRelayAttachmentFixture.testSupport.js';

const LARGE = 256 * 1024;

it('leaves a file the server calls too large to LAN and keeps relaying text and other attachments', async () => {
  const server = rejectingServer(413);
  const fixture = await relayFixture({ mode: 'unlimited' }, { intercept: server.intercept });
  try {
    const [source, target] = fixture.peers;
    const large = await addAttachment(source.assets, Buffer.alloc(LARGE, 0x71));
    const small = await addAttachment(source.assets, Buffer.from('Small enough'));
    await edit(source.peer, [large.key, small.key], 'article');
    expect(await fixture.sync(source)).toMatchObject({ attachmentsPending: false });
    await edit(source.peer, [], 'later');
    await source.reopen();
    await fixture.sync(source);
    expect(server.rejected()).toBe(1);

    await fixture.sync(target);
    await target.reopen();
    expect(hasNode(target, 'article') && hasNode(target, 'later')).toBe(true);
    expect(await readFile(path.join(target.assets, small.key))).toEqual(small.bytes);
    await expect(stat(path.join(target.assets, large.key))).rejects.toMatchObject({ code: 'ENOENT' });

    // The receiver asks for the missing file once; the refusal must not turn into endless uploads.
    for (let round = 0; round < 3; round++) { await fixture.sync(source); await fixture.sync(target); }
    expect(server.rejected()).toBe(2);
    expect(await fixture.lan()).toMatchObject({ complete: true });
    await target.reopen();
    expect(await readFile(path.join(target.assets, large.key))).toEqual(large.bytes);
  } finally { await fixture.close(); }
});

it('sends later text while a full server keeps refusing an attachment, then resumes the same packet', async () => {
  const server = rejectingServer(507);
  const fixture = await relayFixture({ mode: 'unlimited' }, { intercept: server.intercept });
  try {
    const [source, target] = fixture.peers;
    const large = await addAttachment(source.assets, Buffer.alloc(LARGE, 0x72));
    await edit(source.peer, [large.key], 'article');
    await expect(fixture.sync(source)).rejects.toThrow('webdav_relay_stage_failed:507');
    await edit(source.peer, [], 'later');
    await source.reopen();
    await expect(fixture.sync(source)).rejects.toThrow('webdav_relay_stage_failed:507');
    await fixture.sync(target);
    await target.reopen();
    expect(hasNode(target, 'later')).toBe(true);

    server.accept();
    await source.reopen();
    await fixture.sync(source);
    expect(new Set(fixture.uploads).size).toBe(1);
    await fixture.sync(target);
    expect(await readFile(path.join(target.assets, large.key))).toEqual(large.bytes);
  } finally { await fixture.close(); }
});

it.each([
  { mode: 'limited', max_mib: 1 }, { mode: 'off' }
] as const satisfies readonly WebDavAttachmentPolicy[])('drops a refused upload once the policy becomes $mode', async next => {
  const server = rejectingServer(507);
  const policy: WebDavAttachmentPolicy = { mode: 'unlimited' };
  const fixture = await relayFixture(policy, { intercept: server.intercept });
  try {
    const [source] = fixture.peers;
    const large = await addAttachment(source.assets, Buffer.alloc(WEB_DAV_ATTACHMENT_MIB + 1, 0x73));
    await edit(source.peer, [large.key], 'article');
    await expect(fixture.sync(source)).rejects.toThrow('webdav_relay_stage_failed:507');
    Object.assign(policy, next);
    // The upload may already have settled, so it is checked once more before it is given up.
    await expect(fixture.sync(source)).rejects.toThrow('webdav_relay_stage_failed:507');
    expect(await fixture.sync(source)).toMatchObject({ attachmentsPending: false });
    const uploads = fixture.uploads.length;
    await fixture.sync(source);
    expect(fixture.uploads).toHaveLength(uploads);
  } finally { await fixture.close(); }
});

function rejectingServer(status: number) {
  let accepting = false;
  let rejected = 0;
  const intercept: NonNullable<NonNullable<Parameters<typeof relayFixture>[1]>['intercept']> = (response, request) => {
    if (accepting || request.method !== 'PUT' || !request.url!.endsWith('.asset.dat.partial') ||
        Number(request.headers['content-length']) < LARGE) return false;
    rejected++;
    request.resume().once('end', () => response.writeHead(status).end());
    return true;
  };
  return { intercept, rejected: () => rejected, accept: () => { accepting = true; } };
}

async function addAttachment(assets: string, bytes: Buffer) {
  const key = storageKey(bytes);
  await writeFile(path.join(assets, key), bytes);
  return { key, bytes };
}

function hasNode({ peer }: Awaited<ReturnType<typeof relayFixture>>['peers'][number], id: string) {
  return peer.sqlite.prepare('SELECT 1 FROM nodes WHERE id = ?').pluck().get(id) === 1;
}
