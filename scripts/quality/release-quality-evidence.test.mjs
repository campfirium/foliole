// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { findReleaseQualityEvidence, RELEASE_ACCEPTANCE_JOB } from './release-quality-evidence.mjs';

const repository = 'campfirium/foliole';
const targetSha = 'a'.repeat(40);
const run = (changes = {}) => ({ id: 10, path: '.github/workflows/t7-release.yml', head_branch: 'release',
  head_sha: targetSha, event: 'push', conclusion: 'failure', repository: { full_name: repository },
  display_title: `Release (full) @ ${targetSha}`, ...changes });
const accepted = (changes = {}) => ({ name: RELEASE_ACCEPTANCE_JOB, conclusion: 'success', head_sha: targetSha, ...changes });

function find(runs, jobs) {
  return findReleaseQualityEvidence({ repository, targetSha, currentRunId: '99', api: endpoint => {
    const page = Number(/&page=(\d+)/u.exec(endpoint)[1]);
    const rows = values => values.slice((page - 1) * 100, page * 100);
    const id = /runs\/(\d+)\/jobs/u.exec(endpoint)?.[1];
    return id ? { jobs: rows(jobs[id] ?? []) } : { workflow_runs: rows(runs) };
  } });
}

describe('release quality evidence for a resumed stage', () => {
  it('accepts the commit from a run whose packaging failed afterwards', () => {
    expect(find([run()], { 10: [{ name: 'macOS package / Build', conclusion: 'failure', head_sha: targetSha }, accepted()] }))
      .toEqual({ runId: '10' });
  });

  it('reads past the first page of jobs and past a newer run that failed quality', () => {
    const filler = Array.from({ length: 100 }, (_, index) => ({ name: `job ${index}`, conclusion: 'success' }));
    expect(find([run(), run({ id: 11 })], { 11: [accepted({ conclusion: 'failure' })], 10: [...filler, accepted()] }))
      .toEqual({ runId: '10' });
  });

  it.each([
    ['another commit', { head_sha: 'b'.repeat(40) }],
    ['another branch', { head_branch: 'dev' }],
    ['another workflow', { path: '.github/workflows/remote-quality.yml' }],
    ['another repository', { repository: { full_name: 'someone/foliole' } }],
    ['a narrow stage', { display_title: `Release (release-candidate) @ ${targetSha}` }],
    ['this run itself', { id: 99 }]
  ])('refuses %s', (_, changes) => {
    const candidate = run(changes);
    expect(() => find([candidate], { [candidate.id]: [accepted()] })).toThrow('no full release run accepted');
  });

  it.each(['failure', 'skipped', 'cancelled', null])('refuses a run whose acceptance ended %s', conclusion => {
    expect(() => find([run({ conclusion: 'success' })], { 10: [accepted({ conclusion })] })).toThrow('stage=full');
  });

  it('refuses a commit no release run ever tested', () => {
    expect(() => find([], {})).toThrow('no full release run accepted');
  });
});
