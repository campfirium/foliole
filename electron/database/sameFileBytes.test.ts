// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { sameFileBytes } from './sameFileBytes.js';

let root = '';
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-same-file-')); });
afterEach(async () => { vi.restoreAllMocks(); await fs.rm(root, { recursive: true, force: true }); });

it('compares files larger than one chunk without reading either whole', async () => {
  const bytes = Buffer.alloc(3 * 1024 * 1024 + 5, 0x61);
  const left = path.join(root, 'left');
  const right = path.join(root, 'right');
  const different = path.join(root, 'different');
  const shorter = path.join(root, 'shorter');
  await fs.writeFile(left, bytes);
  await fs.writeFile(right, bytes);
  await fs.writeFile(different, Buffer.concat([bytes.subarray(0, bytes.length - 1), Buffer.from('b')]));
  await fs.writeFile(shorter, bytes.subarray(0, bytes.length - 1));
  const readFile = vi.spyOn(fs, 'readFile');
  expect(await sameFileBytes(left, right)).toBe(true);
  expect(await sameFileBytes(left, different)).toBe(false);
  expect(await sameFileBytes(left, shorter)).toBe(false);
  expect(readFile).not.toHaveBeenCalled();
});
