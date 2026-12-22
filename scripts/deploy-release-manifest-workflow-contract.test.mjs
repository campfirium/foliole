// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const source = fs.readFileSync('.github/workflows/deploy-release-manifest.yml', 'utf8');
const workflow = parse(source);
const [frequent, daily] = workflow.on.schedule.map(({ cron }) => cron);

function checksStores(schedule, published) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'store-monitor-gate-'));
  try {
    const output = path.join(temp, 'output');
    const curl = `curl() { [[ -n "$PUBLISHED" ]] || return 22; printf '%s' "$PUBLISHED"; }`;
    const result = spawnSync('bash', ['-c', `${curl}\n${workflow.jobs.gate.steps[0].run}`], { env: {
      ...process.env, GITHUB_OUTPUT: output, RUNNER_TEMP: temp, SCHEDULE: schedule,
      PUBLISHED: published === undefined ? '' : JSON.stringify(published)
    } });
    expect(result.status).toBe(0);
    return fs.readFileSync(output, 'utf8').trim() === 'check=true';
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

const channels = (...statuses) => ({ storeChannels: Object.fromEntries(
  statuses.map((status, index) => [`store-${index}`, { status }])) });

describe('deploy release manifest workflow contract', () => {
  it('passes the verified Play result into the Release update before building the site directory', () => {
    const stores = workflow.jobs.stores;
    const sync = workflow.jobs['sync-testflight-release'];
    expect(stores.steps.find(step => step.with?.name === 'play-release-status')?.with.path)
      .toBe('.tmp/play-release-status.json');
    expect(sync.needs).toBe('stores');
    expect(sync.steps.find(step => step.with?.name === 'play-release-status')?.with.path).toBe('.tmp');
    expect(workflow.jobs.build.needs).toContain('sync-testflight-release');
  });

  it('checks the stores on the frequent schedule only while a published channel is still pending', () => {
    expect(checksStores(frequent, channels('available', 'rejected', 'unavailable'))).toBe(false);
    for (const pending of ['in-review', 'verifying', 'update-in-review']) {
      expect(checksStores(frequent, channels('available', pending))).toBe(true);
    }
    expect(checksStores(frequent, undefined)).toBe(true);
    expect(checksStores(frequent, { storeChannels: {} })).toBe(true);
    expect(checksStores(frequent, {})).toBe(true);
    expect(workflow.jobs.stores.needs).toBe('gate');
    expect(workflow.jobs.stores.if).toContain("needs.gate.outputs.check == 'true'");
    expect(workflow.jobs.build.if).toContain("needs.stores.result == 'success'");
  });

  it('always checks the stores on the daily schedule and on other triggers', () => {
    expect(checksStores(daily, channels('available'))).toBe(true);
    expect(checksStores('', channels('available'))).toBe(true);
  });

  it('runs every external action from a full commit', () => {
    const uses = [...source.matchAll(/uses: (\S+)(.*)/gu)];
    expect(uses.length).toBeGreaterThan(0);
    for (const [, action, note] of uses) {
      expect(action).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40}$/u);
      expect(note, action).toMatch(/^ # v\d+\.\d+\.\d+$/u);
    }
  });

  it('does not download public release attachments while refreshing metadata', () => {
    expect(source).not.toMatch(/\bgh\s+release\s+download\b/u);
  });

  it('names the dev source ref in a variable GitHub lets a step set', () => {
    const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);
    expect(steps.flatMap((step) => Object.keys(step.env ?? {})).filter((name) => /^(?:GITHUB|RUNNER)_(?!TOKEN$)/u.test(name)))
      .toEqual([]);
    expect(steps.find((step) => step.run === 'node scripts/prepare-release-manifest-site.mjs').env)
      .toMatchObject({ RELEASE_MANIFEST_SOURCE_REF: 'refs/heads/dev' });
  });

  it('publishes only merged dev metadata for an already-public Release', () => {
    expect(workflow.on.push.branches).toEqual(['dev']);
    expect(workflow.on.workflow_dispatch.inputs.monitor).toMatchObject({ type: 'boolean', default: false });
    expect(workflow.on.repository_dispatch).toBeUndefined();
    expect(workflow.on.schedule).toEqual([{ cron: '23,53 * * * *' }, { cron: '8 3 * * *' }]);
    expect(workflow.on.release.types).toEqual(['published', 'edited']);
    expect(workflow.jobs.deploy.if).toBe("needs.build.outputs.changed == 'true'");
    expect(source).toContain('test "$DEPLOY_REF" = "refs/heads/dev"');
    expect(source).toContain('releases/tags/v${latest_version}');
    expect(source).toContain('select(.draft == false and .published_at != null)');
    expect(source).toContain('node scripts/prepare-release-manifest-site.mjs');
    expect(workflow.jobs.build.steps.find((step) => step.uses?.startsWith('actions/checkout@')).with['fetch-depth']).toBe(2);
    expect(source).not.toContain('- main');
  });
});
