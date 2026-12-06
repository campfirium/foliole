// @vitest-environment node

import { describe, expect, it, vi } from 'vitest';

import {
  fetchPublishedRelease,
  prepareReleaseManifestSite,
  validateReleaseManifestPublication
} from './prepare-release-manifest-site.mjs';

const VERSION = '0.9.0';
const REPOSITORY = 'campfirium/foliole';
const ASSET = `Foliole-Windows-x64-${VERSION}.exe`;
const REGISTRY = {
  schemaVersion: 1,
  platforms: [{
    id: 'windows', displayName: 'Windows', status: 'active', architectures: ['x64'],
    deliveryChannel: 'github-release', t7Required: true, artifactContract: 'desktop-updater',
    downloadAsset: 'Foliole-Windows-x64-{version}.exe',
    managedAssets: ['Foliole-Windows-x64-{version}.exe'],
    update: { mode: 'electron-updater', baselineVersion: '0.7.2' }
  }]
};
const INTENT = {
  schemaVersion: 1, version: VERSION, publicationMode: 'bridge', selectedPlatforms: ['windows'],
  scopeBasis: { windows: 'Windows bridge package.' }
};
const MANIFEST = {
  desktopUpdater: {
    compatibilityBridgeVersion: VERSION,
    firstCapableVersion: VERSION,
    manualUpgradeFrom: '0.7.0',
    verifiedBaselineVersion: VERSION
  },
  latest: VERSION,
  releases: [{
    platforms: ['windows'],
    url: `https://github.com/${REPOSITORY}/releases/tag/v${VERSION}`,
    version: VERSION
  }]
};
const RELEASE = {
  assets: [{ name: ASSET }],
  draft: false,
  published_at: '2026-07-31T00:00:00Z',
  tag_name: `v${VERSION}`
};
const EN_NOTES = { [VERSION]: { notes: ['Fixed', 'A fix.'] } };
const ZH_NOTES = { [VERSION]: { notes: ['修复', '一个修复。'] } };

function validate(overrides = {}) {
  const manifest = overrides.manifest ?? MANIFEST;
  const version = manifest.latest;
  return validateReleaseManifestPublication({
    enNotes: overrides.enNotes ?? (version === VERSION ? EN_NOTES : { [version]: { notes: ['A change.'] } }),
    intent: overrides.intent ?? INTENT,
    manifest,
    previousManifest: overrides.previousManifest,
    registry: overrides.registry ?? REGISTRY,
    release: overrides.release ?? RELEASE,
    repository: REPOSITORY,
    zhNotes: overrides.zhNotes ?? (version === VERSION ? ZH_NOTES : { [version]: { notes: ['一项变化。'] } })
  });
}

describe('release manifest Pages preparation', () => {
  it('accepts only metadata whose latest entry names the published Release', () => {
    expect(validate()).toEqual({ expectedTag: 'v0.9.0', version: VERSION });
  });

  it('preserves 0.7.1 bootstrap metadata without claiming updater capability', () => {
    const manifest = {
      desktopUpdater: {
        firstCapableVersion: null,
        manualUpgradeFrom: '0.7.0',
        verifiedBaselineVersion: null
      },
      latest: '0.7.1',
      releases: [{
        platforms: ['windows'],
        url: `https://github.com/${REPOSITORY}/releases/tag/v0.7.1`,
        version: '0.7.1'
      }]
    };
    expect(validate({
      intent: { ...INTENT, version: '0.7.1', publicationMode: 'legacy' }, manifest,
      release: { ...RELEASE, assets: [{ name: 'Foliole-Windows-x64-0.7.1.exe' }], tag_name: 'v0.7.1' }
    })).toEqual({ expectedTag: 'v0.7.1', version: '0.7.1' });
  });

  it.each([
    ['draft', { ...RELEASE, draft: true }],
    ['missing publication time', { ...RELEASE, published_at: null }],
    ['wrong tag', { ...RELEASE, tag_name: 'v0.8.0' }]
  ])('rejects a %s release state', (_label, release) => {
    expect(() => validate({ release }))
      .toThrow('already-published');
  });

  it('rejects a manifest URL that does not identify its latest public Release', () => {
    expect(() => validate({
      manifest: { ...MANIFEST, releases: [{ platforms: ['windows'], version: VERSION, url: 'https://example.test' }] }
    })).toThrow('must link');
  });

  it('rejects promotion when updater baseline metadata does not name a public release', () => {
    expect(() => validate({
      manifest: {
        ...MANIFEST,
        desktopUpdater: { ...MANIFEST.desktopUpdater, verifiedBaselineVersion: '0.8.0' }
      }
    })).toThrow('public manifest releases');
  });

  it('rejects edits to already-published platform applicability', () => {
    const previousManifest = {
      releases: [{ version: '0.8.0', platforms: ['macos'], notes: ['Original note.'] }]
    };
    expect(() => validate({
      manifest: {
        ...MANIFEST,
        releases: [
          { version: '0.8.0', platforms: ['windows'], notes: ['Rewritten note.'] },
          ...MANIFEST.releases
        ]
      },
      previousManifest
    })).toThrow('notes and platform applicability are immutable');
  });

  it('rejects assets or manifest platforms outside the frozen scope', () => {
    expect(() => validate({ release: { ...RELEASE, assets: [...RELEASE.assets, { name: 'extra.dmg' }] } }))
      .toThrow('release assets differ from intent');
    expect(() => validate({
      manifest: { ...MANIFEST, releases: [{ ...MANIFEST.releases[0], platforms: ['macos'] }] }
    })).toThrow('platforms must exactly match');
  });

  it('rejects platform-limited notes outside the frozen Release scope', () => {
    expect(() => validate({
      enNotes: { [VERSION]: { notes: [], platformNotes: { macos: ['A macOS fix.'] } } }
    })).toThrow('outside the published platform scope');
  });

  it('queries the official published-release endpoint with explicit API headers', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ json: async () => RELEASE, ok: true, status: 200 });
    await expect(fetchPublishedRelease({ fetchImpl, repository: REPOSITORY, token: 'token', version: VERSION }))
      .resolves.toEqual(RELEASE);
    const [url, request] = fetchImpl.mock.calls[0];
    expect(url).toBe(`https://api.github.com/repos/${REPOSITORY}/releases/tags/v${VERSION}`);
    expect(request.headers.Authorization).toBe('Bearer token');
    expect(request.headers['X-GitHub-Api-Version']).toBe('2026-03-10');
  });

  it('fails closed when the public endpoint cannot find the tag', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    await expect(fetchPublishedRelease({ fetchImpl, repository: REPOSITORY, version: VERSION }))
      .rejects.toThrow('HTTP 404');
  });

  it('rejects preparation before I/O when metadata has not reached dev', async () => {
    await expect(prepareReleaseManifestSite({ ref: 'refs/heads/release' }))
      .rejects.toThrow('only be prepared from dev');
  });

  it('takes the checked-out source ref over the tag ref of a Release event', async () => {
    vi.stubEnv('GITHUB_REF', 'refs/tags/v0.8.0');
    vi.stubEnv('RELEASE_MANIFEST_SOURCE_REF', 'refs/heads/dev');
    try {
      await expect(prepareReleaseManifestSite({ repository: 'invalid' }))
        .rejects.toThrow('must use owner/name');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
