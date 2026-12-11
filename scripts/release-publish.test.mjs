// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { readPublishableDraft, startHostedPublication } from './release-publish.mjs';
import { createFixture } from './release-doctor.test-support.mjs';

const SHA = 'a'.repeat(40);
const draftRead = args => args.includes('assets,body,isDraft,tagName,targetCommitish,url');

function runner(version, calls, { branch = 'release', draft = {} } = {}) {
  const tag = `v${version}`;
  return (command, args) => {
    calls.push([command, ...args]);
    if (command === 'git' && args[0] === 'branch') return `${branch}\n`;
    if (command === 'git' && args[0] === 'rev-parse') return `${SHA}\n`;
    if (args[0] === 'workflow') return '';
    if (args[2] === tag && draftRead(args)) {
      return JSON.stringify({
        isDraft: true, tagName: tag, targetCommitish: SHA,
        assets: [{ name: `Foliole-Windows-x64-${version}.exe` }],
        body: `### Fixed\n\nA fix.\n\n---\n\n| **Windows** |\n| :---: |\n| x64 |\n| [EXE](https://github.com/campfirium/foliole/releases/download/${tag}/Foliole-Windows-x64-${version}.exe) |`,
        ...draft
      });
    }
    throw new Error(`unexpected ${command} ${args.join(' ')}`);
  };
}

const manifest = {
  desktopUpdater: { compatibilityBridgeVersion: '0.8.0' }, latest: '0.8.0',
  releases: [{ version: '0.8.0', platforms: ['windows'] }]
};

describe('release hand-off to hosted publication', () => {
  it('dispatches the hosted workflow on release for the approved Draft without publishing locally', async () => {
    const fixture = await createFixture({ manifest });
    const calls = [];
    await expect(startHostedPublication({ cwd: fixture.rootDir, run: runner(fixture.version, calls) }))
      .resolves.toEqual({ sha: SHA, tag: `v${fixture.version}` });
    expect(calls.find(call => call[1] === 'workflow')).toEqual(['gh', 'workflow', 'run', 'release-publish.yml',
      '-R', 'campfirium/foliole', '--ref', 'release', '-f', `tag=v${fixture.version}`]);
    expect(calls.some(call => call.includes('--draft=false'))).toBe(false);
  });

  it('keeps the bridge latest decision for the hosted publication', async () => {
    const fixture = await createFixture({
      manifest: { latest: '0.8.0', releases: [] },
      releaseIntent: {
        schemaVersion: 1, version: '0.9.0', publicationMode: 'bridge',
        selectedPlatforms: ['windows'], scopeBasis: { windows: 'Complete bridge.' }
      }
    });
    const draft = await readPublishableDraft({ cwd: fixture.rootDir, run: runner(fixture.version, []) });
    expect(draft.publication.makeLatest).toBe(true);
    expect(draft.tag).toBe('v0.9.0');
  });

  it('refuses a non-Draft release and a checkout off the release branch', async () => {
    const fixture = await createFixture();
    const calls = [];
    await expect(startHostedPublication({ cwd: fixture.rootDir,
      run: runner(fixture.version, calls, { draft: { isDraft: false } }) }))
      .rejects.toThrow('requires the approved unpublished Draft');
    await expect(startHostedPublication({ cwd: fixture.rootDir, run: runner(fixture.version, calls, { branch: 'dev' }) }))
      .rejects.toThrow('exact release branch');
    expect(calls.some(call => call[1] === 'workflow')).toBe(false);
  });

  it.each(['### Fixed\n\nA fix.', '### Download\n\n| Windows |\n| --- |\n| [0.8.0](https://github.com/campfirium/foliole/releases/download/v0.8.0/Foliole-Windows-x64-0.8.0.exe) |'])(
    'refuses the hand-off when the reviewed body omits or misidentifies verified downloads', async body => {
      const fixture = await createFixture(); const calls = [];
      await expect(startHostedPublication({ cwd: fixture.rootDir, run: runner(fixture.version, calls, { draft: { body } }) }))
        .rejects.toThrow(/Download|download/u);
      expect(calls.some(call => call[1] === 'workflow')).toBe(false);
    });
});
