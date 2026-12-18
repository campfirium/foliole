// @vitest-environment node

import path from 'node:path';

import { expect, it } from 'vitest';

import { NODE_SEA_RELEASE, resolveNodeSeaReleasePaths } from './node-sea-runtime.mjs';

it('pins the official arm64 Node SEA runtime and checksum', () => {
  expect(NODE_SEA_RELEASE).toEqual({
    archive: 'node-v26.15.1-darwin-arm64.tar.gz',
    sha256: '61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515',
    version: '26.15.1'
  });
  expect(resolveNodeSeaReleasePaths('/repo').nodePath).toBe(
    path.join('/repo', '.tmp/macos/node-sea-runtime/node-v26.15.1-darwin-arm64/bin/node')
  );
});
