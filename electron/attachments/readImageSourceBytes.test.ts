// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../database/connection.js', () => ({ openDatabaseConnection: vi.fn(), runWithDatabaseConnectionOwner: vi.fn() }));

import { MAX_IMAGE_BYTES, prepareCanonicalImageAttachment, readImageSourceBytes } from './importImageAttachmentBytes.js';

let root = '';
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-image-source-')); });
afterEach(async () => { vi.restoreAllMocks(); await fs.rm(root, { recursive: true, force: true }); });

it('reads an image within the limit and refuses a larger one before reading it', async () => {
  const small = path.join(root, 'small.png');
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('pixels')]);
  await fs.writeFile(small, png);
  const huge = path.join(root, 'huge.png');
  await fs.writeFile(huge, png);
  await fs.truncate(huge, MAX_IMAGE_BYTES + 1);
  const readFile = vi.spyOn(fs, 'readFile');

  expect(await readImageSourceBytes(small)).toEqual(png);
  const refused = await readImageSourceBytes(huge);
  expect(refused.byteLength).toBe(0);
  expect(prepareCanonicalImageAttachment(refused)).toBeNull();
  expect(readFile).toHaveBeenCalledTimes(1);
});
