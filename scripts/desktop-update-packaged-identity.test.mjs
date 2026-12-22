// @vitest-environment node

import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createPackage } from '@electron/asar';
import { describe, expect, it } from 'vitest';

import { validatePackagedDesktopIdentity, validatePackagedWindowsPublisher } from './desktop-update-packaged-identity.mjs';

async function createAsar(channel) {
  const root = await mkdtemp(path.join(tmpdir(), 'foliole-packaged-identity-'));
  const source = path.join(root, 'source');
  const asarPath = path.join(root, 'app.asar');
  await import('node:fs/promises').then(({ mkdir }) => mkdir(source));
  await writeFile(path.join(source, 'package.json'), JSON.stringify({
    folioleBuildChannel: channel,
    version: '0.8.0'
  }));
  await createPackage(source, asarPath);
  return asarPath;
}

describe('packaged desktop update identity', () => {
  it('accepts the packaged GitHub distribution identity', async () => {
    const asarPath = await createAsar('github');
    expect(validatePackagedDesktopIdentity({ asarPath, version: '0.8.0' }))
      .toEqual({ channel: 'github', version: '0.8.0' });
  });

  it('rejects a MAS package even when it shares the Electron runtime', async () => {
    const asarPath = await createAsar('mas');
    expect(() => validatePackagedDesktopIdentity({ asarPath, version: '0.8.0' }))
      .toThrow('not a GitHub updater distribution');
  });

  it('requires the packaged updater to verify the release publisher', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'foliole-packaged-publisher-'));
    const asarPath = path.join(root, 'app.asar');
    const check = () => validatePackagedWindowsPublisher({ asarPath, publisher: 'Release Publisher' });
    const writeConfig = (publisher) => writeFile(path.join(root, 'app-update.yml'),
      `provider: generic\nurl: https://example.test\n${publisher}`);

    await expect(check()).rejects.toThrow('app-update.yml');
    await writeConfig('');
    await expect(check()).rejects.toThrow('publisherName mismatch: null');
    await writeConfig('publisherName:\n  - Someone Else\n');
    await expect(check()).rejects.toThrow('publisherName mismatch');
    await writeConfig('publisherName:\n  - Release Publisher\n');
    await expect(check()).resolves.toBeUndefined();
    await expect(validatePackagedWindowsPublisher({ asarPath, publisher: '' })).rejects.toThrow('is required');
  });
});
