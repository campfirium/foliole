// @vitest-environment node
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { persistAttachmentFile, persistPdfSourceFile, persistPdfSourceFileAsync } from '../database/importPipelineAttachments.js';
import { writeStoredDataImageFiles } from '../database/storedDataImageFiles.js';

import { publishImmutableAttachment, publishImmutableAttachmentBytes, renameVerifiedAttachment } from './publishImmutableAttachment.js';

// A power cut cannot be simulated here; these tests only check that every file is flushed before it gets its name.
const calls = vi.hoisted(() => ({ log: [] as string[], descriptors: new Map<number, string>(), assetsDir: '' }));
vi.mock('node:fs', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs')>();
  const patched = {
    openSync: (...args: Parameters<typeof actual.openSync>) => {
      const descriptor = actual.openSync(...args);
      calls.descriptors.set(descriptor, String(args[0]));
      return descriptor;
    },
    fsyncSync: (descriptor: number) => {
      actual.fsyncSync(descriptor);
      calls.log.push(`sync ${calls.descriptors.get(descriptor)}`);
    },
    renameSync: (from: string, to: string) => { calls.log.push(`rename ${from}`); actual.renameSync(from, to); },
    promises: {
      ...actual.promises,
      open: async (...args: Parameters<typeof actual.promises.open>) => {
        const handle = await actual.promises.open(...args);
        const sync = handle.sync.bind(handle);
        handle.sync = async () => { await sync(); calls.log.push(`sync ${String(args[0])}`); };
        return handle;
      },
      rename: async (from: string, to: string) => { calls.log.push(`rename ${from}`); await actual.promises.rename(from, to); }
    }
  };
  return { ...actual, ...patched, default: { ...actual, ...patched } };
});
vi.mock('node:fs/promises', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return { ...actual,
    rename: async (from: string, to: string) => { calls.log.push(`rename ${from}`); await actual.rename(from, to); } };
});
vi.mock('./resourceResolver.js', () => ({
  resolveAttachmentAssetsDir: () => calls.assetsDir,
  resolveAttachmentStoragePath: (hash: string) => path.join(calls.assetsDir, `${hash}.pdf`)
}));

const bytes = Buffer.from('attachment that must survive a power cut');
const hash = createHash('sha256').update(bytes).digest('hex');
let root = '';
let destination = '';

beforeEach(async () => {
  await mkdir(path.resolve('.tmp/artifacts'), { recursive: true });
  root = await mkdtemp(path.resolve('.tmp/artifacts/attachment-durability-'));
  calls.assetsDir = path.join(root, 'assets');
  destination = path.join(calls.assetsDir, `${hash}.pdf`);
  await mkdir(calls.assetsDir);
  calls.log.length = 0;
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** The one rename must be preceded by a flush of the very file it names. */
async function expectFlushedThenNamed() {
  const renames = calls.log.filter(entry => entry.startsWith('rename '));
  expect(renames).toHaveLength(1);
  const temporary = renames[0]!.slice('rename '.length);
  expect(calls.log.slice(0, calls.log.indexOf(renames[0]!))).toContain(`sync ${temporary}`);
  expect(await readFile(destination)).toEqual(bytes);
  expect(await readdir(calls.assetsDir)).toEqual([path.basename(destination)]);
}

async function sourceFile() {
  const source = path.join(root, 'source.pdf');
  await writeFile(source, bytes);
  return source;
}

it.each([
  ['in-memory import', () => publishImmutableAttachmentBytes(destination, hash, bytes)],
  ['copied import', () => publishImmutableAttachment(destination, hash, temporary => writeFile(temporary, bytes))],
  ['received file', async () => {
    const partial = path.join(calls.assetsDir, `.attachment-${hash}.partial`);
    await writeFile(partial, bytes);
    await renameVerifiedAttachment(partial, destination, hash);
  }],
  ['PDF import', async () => { persistPdfSourceFile(await sourceFile()); }],
  ['background PDF import', async () => { await persistPdfSourceFileAsync(await sourceFile()); }],
  ['imported image bytes', async () => { persistAttachmentFile(destination, bytes); }],
  ['upgraded inline image', async () => {
    writeStoredDataImageFiles(calls.assetsDir, [{ bytes, hash, storageKey: `${hash}.pdf`, mimeType: 'application/pdf' } as never]);
  }]
])('flushes a %s before giving it the content address', async (_name, publish) => {
  await publish();
  await expectFlushedThenNamed();
});

it('still publishes a copy that kept the read-only mode of its source', async () => {
  await publishImmutableAttachment(destination, hash, async temporary => {
    await writeFile(temporary, bytes);
    await chmod(temporary, 0o444);
  });
  await expectFlushedThenNamed();
  expect((await stat(destination)).mode & 0o200).toBe(0o200);
});
