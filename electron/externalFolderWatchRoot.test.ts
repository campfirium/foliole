// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, it, vi } from 'vitest';

import { isNetworkMountPath, readExternalFolderRoot, watchExternalFolderRoot } from './externalFolderWatchRoot.js';

const MOUNTS = [
  '/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)',
  '/dev/disk7s1 on /Volumes/UD (apfs, local, nodev, nosuid, journaled, noowners)',
  '/dev/disk8s1 on /Volumes/Elements (ufsd_NTFS, local, nodev, nosuid, noowners)',
  '//user@nas._smb._tcp.local/notes on /Volumes/notes (smbfs, nodev, nosuid, mounted by user)',
  'nas:/export on /Volumes/My Share (nfs, nodev, nosuid)'
].join('\n');

it.each([
  ['/Users/someone/notes', false],
  ['/Volumes/UD/notes', false],
  ['/Volumes/Elements', false],
  ['/Volumes/notes', true],
  ['/Volumes/notes/deep/er', true],
  ['/Volumes/notes-on-this-disk', false],
  ['/Volumes/My Share/notes', true]
])('reads whether %s is on a network volume', (folderPath, expected) => {
  expect(isNetworkMountPath(MOUNTS, folderPath)).toBe(expected);
});

it('tells a reachable folder from a missing one and notices a replacement', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-watch-root-'));
  const folder = path.join(temp, 'folder');
  try {
    expect(await readExternalFolderRoot(folder)).toEqual({ kind: 'missing' });
    await fs.mkdir(folder);
    const first = await readExternalFolderRoot(folder);
    expect(first).toMatchObject({ kind: 'present', realPath: await fs.realpath(folder) });
    await fs.rename(folder, path.join(temp, 'old'));
    await fs.mkdir(folder);
    const second = await readExternalFolderRoot(folder);
    expect(second.kind === 'present' && first.kind === 'present' && second.identity !== first.identity).toBe(true);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

it('closes the watch at the first report of a deleted Windows root', () => {
  let report: (type: string, name: string) => void = () => undefined;
  const close = vi.fn();
  const fakeWatch = ((_root: string, _options: unknown, listener: typeof report) => {
    report = listener;
    return { close, on: () => undefined };
  }) as unknown as Parameters<typeof watchExternalFolderRoot>[3];
  const listener = vi.fn();
  const onError = vi.fn();
  watchExternalFolderRoot('C:\\notes', listener, onError, fakeWatch);

  report('change', 'sub\\note.md');
  for (let index = 0; index < 3; index += 1) report('rename', '\\\\?\\C:\\notes');

  expect(listener.mock.calls).toEqual([[false, 'sub/note.md']]);
  expect(close).toHaveBeenCalledOnce();
  expect(onError).toHaveBeenCalledOnce();
});
