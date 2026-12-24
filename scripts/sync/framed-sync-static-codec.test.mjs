// @vitest-environment node
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { framedSyncStaticCodecSource } from './framed-sync-static-codec.mjs';

const read = (file) => readFile(path.resolve('lib/core/sync/generated', file), 'utf8');

describe('framed sync static codec', () => {
  it('matches the production schema and the installed protobufjs', async () => {
    const expected = framedSyncStaticCodecSource(JSON.parse(await read('framed-sync-v29-schema.json')));
    expect(await read('framed-sync-v29-codec.ts') === expected,
      'stale codec: run node scripts/sync/generate-framed-sync-golden.mjs').toBe(true);
  });
});
