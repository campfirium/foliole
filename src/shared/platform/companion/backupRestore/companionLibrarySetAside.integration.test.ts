import { readFileSync } from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSpareDevice } from './companionBackupRestoreDevice.testSupport';
import { setAsideCompanionLibrary } from './companionLibrarySetAside';

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

/** A phone whose library holds the user's topic but no longer opens. */
async function blockedDevice() {
  const device = await createSpareDevice(cleanups);
  await device.owner.runWriter(db => db.run("UPDATE companion_meta SET key = 'lost' WHERE key = 'device_id'"), { kind: 'business' });
  await device.owner.close();
  await expect(device.reopen()).rejects.toThrow('identity-missing');
  const context = { hostName: 'Spare Phone', now: () => '2026-12-22T00:00:00Z', openCandidate: device.openCandidate,
    port: device.port, forgetBackupFolder: vi.fn(async () => undefined), reload: vi.fn() };
  return { context, device };
}

const TOPICS = "SELECT id FROM nodes WHERE kind = 'topic'";

describe('a library that cannot be opened', () => {
  it('makes room for an empty library that opens, and is kept byte for byte', async () => {
    const { context, device } = await blockedDevice();
    const before = readFileSync(device.library);

    await setAsideCompanionLibrary(context);
    expect(context.reload).toHaveBeenCalledOnce();

    const fresh = await device.reopen();
    expect(await fresh.read(db => db.query(TOPICS))).toEqual([]);
    expect(await fresh.read(db => db.query("SELECT value FROM companion_meta WHERE key = 'host_name'"))).toEqual([{ value: 'Spare Phone' }]);
    await fresh.close();
    const kept = path.join(path.dirname(device.library), 'restore-previous', path.basename(device.library));
    expect(readFileSync(kept).equals(before)).toBe(true);
  });

  it('can be put back once the app can open it', async () => {
    const { context, device } = await blockedDevice();
    await setAsideCompanionLibrary(context);
    await device.port.revert();
    const sqlite = new Database(device.library);
    sqlite.exec("UPDATE companion_meta SET key = 'device_id' WHERE key = 'lost'");
    sqlite.close();
    const restored = await device.reopen();
    expect(await restored.read(db => db.query(TOPICS))).toEqual([{ id: 'spare-topic' }]);
    await restored.close();
  });

  it('stays in place when the new library cannot be created', async () => {
    const { context, device } = await blockedDevice();
    const before = readFileSync(device.library);
    await expect(setAsideCompanionLibrary({ ...context, openCandidate: async () => { throw new Error('disk full'); } }))
      .rejects.toThrow('disk full');
    expect(device.port.commit).not.toHaveBeenCalled();
    expect(device.port.discard).toHaveBeenCalledOnce();
    expect(context.reload).not.toHaveBeenCalled();
    expect(readFileSync(device.library).equals(before)).toBe(true);
  });

  it('leaves the backup folder of the old library alone, so the empty library never backs up over it', async () => {
    const { context } = await blockedDevice();
    await setAsideCompanionLibrary({ ...context, openCandidate: async () => { throw new Error('disk full'); } }).catch(() => undefined);
    expect(context.forgetBackupFolder).not.toHaveBeenCalled();
    context.forgetBackupFolder.mockRejectedValueOnce(new Error('folder unavailable'));
    await setAsideCompanionLibrary(context);
    expect(context.forgetBackupFolder).toHaveBeenCalledOnce();
    expect(context.reload).toHaveBeenCalledOnce();
    expect(context.forgetBackupFolder.mock.invocationCallOrder[0]).toBeLessThan(context.reload.mock.invocationCallOrder[0]!);
  });

  it('never replaces an earlier kept library unless the user agreed to that', async () => {
    const { context, device } = await blockedDevice();
    device.port.previous.mockResolvedValue({ exists: true, savedAt: null });
    await expect(setAsideCompanionLibrary(context)).rejects.toThrow('set_aside_previous_exists');
    expect(device.port.stageEmpty).not.toHaveBeenCalled();
    expect(device.port.commit).not.toHaveBeenCalled();
    await setAsideCompanionLibrary({ ...context, replacePrevious: true });
    expect(device.port.commit).toHaveBeenCalledOnce();
  });
});
