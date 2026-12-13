// @vitest-environment node

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { decideHostedPublication, observeStoreChannels, REVIEW_WINDOW_MS, runHostedPublication } from './release-hosted-publish.mjs';
import { createFixture } from './release-doctor.test-support.mjs';

const SHA = 'a'.repeat(40);
const T0 = Date.parse('2026-12-11T12:00:00Z');
const at = minutes => new Date(T0 + minutes * 60 * 1000).toISOString();

describe('hosted publication decision', () => {
  it('publishes at once when every selected store approved', () => {
    expect(decideHostedPublication({ now: T0, channels: [
      { id: 'ios', status: 'available', registeredAt: at(0) },
      { id: 'android', status: 'available', registeredAt: at(5) }
    ] }).action).toBe('publish');
  });

  it('publishes without store platforms selected', () => {
    expect(decideHostedPublication({ now: T0, channels: [] }).action).toBe('publish');
  });

  it('waits inside the review window and counts it from the later submission', () => {
    const channels = [
      { id: 'ios', status: 'in-review', registeredAt: at(0) },
      { id: 'android', status: 'available', registeredAt: at(30) }
    ];
    const waiting = decideHostedPublication({ now: T0 + REVIEW_WINDOW_MS + 10 * 60 * 1000, channels });
    expect(waiting).toMatchObject({ action: 'wait', deadline: T0 + 30 * 60 * 1000 + REVIEW_WINDOW_MS });
    expect(decideHostedPublication({ now: T0 + 30 * 60 * 1000 + REVIEW_WINDOW_MS, channels }).action).toBe('publish');
  });

  it('publishes after the window while a store is still reviewing or verifying', () => {
    for (const status of ['in-review', 'verifying']) {
      expect(decideHostedPublication({ now: T0 + REVIEW_WINDOW_MS,
        channels: [{ id: 'ios', status, registeredAt: at(0) }] }).action, status).toBe('publish');
    }
  });

  it('publishes after the window when a store status cannot be queried, and waits before it', () => {
    const channels = [{ id: 'ios', status: 'unknown', registeredAt: at(0) }];
    expect(decideHostedPublication({ now: T0 + REVIEW_WINDOW_MS - 1, channels }).action).toBe('wait');
    expect(decideHostedPublication({ now: T0 + REVIEW_WINDOW_MS, channels }).action).toBe('publish');
  });

  it('publishes with a rejected, unavailable or unrecorded store once no store is still reviewing, and reports it', () => {
    for (const status of ['rejected', 'unavailable', 'missing']) {
      const decision = decideHostedPublication({ now: T0, channels: [
        { id: 'ios', status: 'available', registeredAt: at(0) },
        { id: 'android', status, registeredAt: at(0) }
      ] });
      expect(decision, status).toMatchObject({ action: 'publish', problems: [`android is ${status}`] });
    }
    expect(decideHostedPublication({ now: T0, channels: [
      { id: 'ios', status: 'rejected', registeredAt: at(0) },
      { id: 'android', status: 'in-review', registeredAt: at(0) }
    ] })).toMatchObject({ action: 'wait', problems: ['ios is rejected'] });
  });
});

describe('store registration lookups', () => {
  it.each(['ios', 'android'])('waits on %s transport errors but reports a confirmed absence', async id => {
    const identity = { intent: { selectedPlatforms: [id], version: '1.0.0' } };
    const read = github => observeStoreChannels({ github, identity, sha: SHA });
    const channels = await read(async () => { throw new Error('timeout'); });
    expect(channels).toEqual([{ id, status: 'unknown' }]);
    const decide = now => decideHostedPublication({ channels, now, startedAt: T0 });
    expect(decide(T0 + REVIEW_WINDOW_MS - 1)).toMatchObject({ action: 'wait', deadline: T0 + REVIEW_WINDOW_MS });
    expect(decide(T0 + REVIEW_WINDOW_MS).action).toBe('publish');
    expect(await read(async () => [])).toEqual([{ id, status: 'missing' }]);
    await expect(read(async () => [{}])).rejects.toThrow();
  });
});

async function scenario({ releases, statuses, latest = 'v0.8.0', budgetMs = 0, final = false }) {
  const fixture = await createFixture({ manifest: {
    desktopUpdater: { compatibilityBridgeVersion: '0.8.0' }, latest: '0.8.0',
    releases: [{ version: '0.8.0', platforms: ['windows'] }]
  } });
  const tag = `v${fixture.version}`;
  const calls = []; let published = false; let clock = T0; let views = 0;
  const run = (command, args) => {
    calls.push([command, ...args]);
    if (command === 'git') return `${SHA}\n`;
    if (args[0] === 'api') return 'identical\n';
    if (args.includes('--draft=false')) { published = true; return ''; }
    if (args[0] === 'release' && args[2] === '-R') return JSON.stringify({ tagName: published || latest === 'self' ? tag : latest });
    const state = releases?.[Math.min(views, releases.length - 1)] ?? { isDraft: !published };
    if (args.includes('isDraft,tagName,targetCommitish')) views += 1;
    return JSON.stringify({ tagName: tag, targetCommitish: SHA, assets: [{ name: `Foliole-Windows-x64-${fixture.version}.exe` }],
      body: `### Fixed\n\nA fix.\n\n---\n\n| **Windows** |\n| :---: |\n| x64 |\n| [EXE](https://github.com/campfirium/foliole/releases/download/${tag}/Foliole-Windows-x64-${fixture.version}.exe) |`,
      ...state });
  };
  let observed = 0; const synced = [];
  const result = runHostedPublication({ tag, budgetMs, final, cwd: fixture.rootDir, run, github: {},
    now: () => clock, sleep: async ms => { clock += ms; },
    observeChannels: async () => statuses[Math.min(observed++, statuses.length - 1)],
    syncCells: async ({ channels }) => { synced.push(channels); } });
  return { result, calls, synced, tag, get published() { return published; } };
}

const ios = (status, minutes = 0) => [{ id: 'ios', status, registeredAt: at(minutes) }];

describe('hosted publication run', () => {
  it('publishes the approved Draft as latest and swaps approved download cells', async () => {
    const run = await scenario({ statuses: [ios('available')] });
    await expect(run.result).resolves.toMatchObject({ state: 'published' });
    expect(run.calls.find(call => call.includes('--draft=false'))).toContain('--latest=true');
    expect(run.synced).toEqual([ios('available')]);
  });

  it('checks every ten minutes until the review window elapses, then publishes', async () => {
    const run = await scenario({ statuses: [ios('in-review')], budgetMs: 7 * 60 * 60 * 1000 });
    await expect(run.result).resolves.toMatchObject({ state: 'published' });
    expect(run.calls.filter(call => call.includes('isDraft,tagName,targetCommitish')).length).toBeGreaterThan(30);
  });

  it('hands the remaining wait to the next job, and the last job publishes whatever the stores say', async () => {
    const pending = await scenario({ statuses: [ios('in-review', 300)], budgetMs: 20 * 60 * 1000 });
    await expect(pending.result).resolves.toMatchObject({ state: 'pending' });
    expect(pending.published).toBe(false);
    const last = await scenario({ statuses: [ios('in-review', 300)], budgetMs: 20 * 60 * 1000, final: true });
    await expect(last.result).resolves.toMatchObject({ state: 'published' });
    expect(last.published).toBe(true);
  });

  it('publishes when review rejects the build and returns the problem for the failed-run notice', async () => {
    const run = await scenario({ statuses: [ios('rejected')] });
    await expect(run.result).resolves.toMatchObject({ state: 'published', problems: ['ios is rejected'] });
    expect(run.published).toBe(true);
    expect(run.synced).toEqual([ios('rejected')]);
  });

  it('succeeds again on a rerun after publication without publishing twice', async () => {
    const run = await scenario({ releases: [{ isDraft: false }], latest: 'self', statuses: [ios('available')] });
    await expect(run.result).resolves.toMatchObject({ state: 'published', reason: 'already public' });
    expect(run.synced).toEqual([ios('available')]);
    expect(run.calls.some(call => call.includes('--draft=false'))).toBe(false);
  });

  it('refuses a Release that no longer targets the checked-out candidate', async () => {
    const run = await scenario({ releases: [{ isDraft: true, targetCommitish: 'b'.repeat(40) }], statuses: [ios('available')] });
    await expect(run.result).rejects.toThrow('no longer targets');
  });
});

describe('hosted publication workflow', () => {
  const workflow = parse(fs.readFileSync('.github/workflows/release-publish.yml', 'utf8'));

  it('runs only by dispatch on release and splits the wait across two jobs under the runner limit', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    expect(workflow.concurrency['cancel-in-progress']).toBe(false);
    const { 'wait-and-publish': first, 'continue-waiting': second } = workflow.jobs;
    expect(first.if).toContain("github.ref == 'refs/heads/release'");
    expect(second.needs).toBe('wait-and-publish');
    expect(second.if).toBe("needs.wait-and-publish.outputs.state == 'pending'");
    for (const job of [first, second]) {
      expect(job['timeout-minutes']).toBeLessThan(360);
      expect(job.permissions).toEqual({ contents: 'write', deployments: 'read' });
      expect(job.steps.at(-1).run).toContain('node scripts/release-hosted-publish.mjs --tag "$TAG" --budget-minutes 200');
    }
    expect(second.steps.at(-1).run).toContain('--final');
    expect(first.steps.at(-1).run).not.toContain('--final');
  });
});
