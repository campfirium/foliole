// @vitest-environment node

import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import { checkOnlineDownloadDirectory } from './release-doctor-post-publish.mjs';
import { createPlatformDownloadDirectory } from './release-download-directory.mjs';
import { IOS_INVITATION } from './ios/testflight-candidate.mjs';
import { findCheck } from './release-doctor.test-support.mjs';

const VERSION = '0.9.0';
const registry = JSON.parse(await readFile('.github/release-platforms.json', 'utf8'));
const selectedPlatforms = ['macos', 'windows', 'linux', 'android', 'ios'];
const identity = { registry, intent: { selectedPlatforms } };

function publishedDirectory() {
  const assets = registry.platforms.filter((platform) => platform.downloadAsset)
    .map((platform) => ({ name: platform.downloadAsset.replaceAll('{version}', VERSION) }));
  const directory = createPlatformDownloadDirectory({
    manifest: { latest: VERSION, releases: [{ version: VERSION, platforms: selectedPlatforms }] },
    publishedReleases: { [VERSION]: { assets, draft: false, published_at: '2026-01-01T00:00:00Z', tag_name: `v${VERSION}` } },
    registry
  });
  directory.storeChannels = { ios: { version: VERSION, build: 'build-id', status: 'available', url: IOS_INVITATION } };
  return directory;
}

async function statuses(directory) {
  const checks = await checkOnlineDownloadDirectory(VERSION, identity, async () => directory);
  return [
    findCheck({ checks }, 'Pages download platforms').status,
    findCheck({ checks }, 'Pages selected downloads').status
  ];
}

describe('post-public download directory', () => {
  it('accepts the published directory that lists iPhone under store channels', async () => {
    expect(await statuses(publishedDirectory())).toEqual(['PASS', 'PASS']);
  });

  it.each([
    ['store channels', (directory) => { delete directory.storeChannels; }],
    ['the iPhone channel', (directory) => { delete directory.storeChannels.ios; }]
  ])('fails both checks without %s', async (_label, change) => {
    const directory = publishedDirectory();
    change(directory);
    expect(await statuses(directory)).toEqual(['FAIL', 'FAIL']);
  });

  it.each([
    ['version', '0.8.0'],
    ['status', 'rejected'],
    ['build', ''],
    ['url', 'https://testflight.apple.com/join/other']
  ])('fails when the iPhone channel %s does not match the release', async (field, value) => {
    const directory = publishedDirectory();
    directory.storeChannels.ios[field] = value;
    expect(await statuses(directory)).toEqual(['PASS', 'FAIL']);
  });

  it('fails when an installer platform is missing', async () => {
    const directory = publishedDirectory();
    delete directory.platforms.windows;
    expect(await statuses(directory)).toEqual(['FAIL', 'FAIL']);
  });

  it('fails when an installer points to another release', async () => {
    const directory = publishedDirectory();
    directory.platforms.macos.version = '0.8.0';
    expect(await statuses(directory)).toEqual(['PASS', 'FAIL']);
  });

  it.each(['in-review', 'update-in-review'])('warns instead of failing while the iPhone build is still %s after publication', async status => {
    const directory = publishedDirectory();
    directory.storeChannels.ios = { version: VERSION, build: 'build-id', status };
    expect(await statuses(directory)).toEqual(['PASS', 'WARN']);
    directory.platforms.windows.version = '0.8.0';
    expect(await statuses(directory)).toEqual(['PASS', 'FAIL']);
  });
});
