// @vitest-environment node
import { expect, it } from 'vitest';
import { createChainVerdict, fullChainStages, QA_BASELINE_REUSE, RELEASE_OWN_STAGES } from '../quality/chain-verdict.mjs';
import { BASELINE_CHAIN_ADMISSION, createPlayRegistration, verifyPlaySource } from './mobile-candidate-provenance.mjs';
import { registrationFixture } from './mobile-candidate-test-fixtures.mjs';

it.each(['dev-remote', 'release-t7'])('binds a signed candidate to actual run, original attempt and full %s quality', lane => {
  const f = registrationFixture(lane);
  f.candidate.untrustedCommand = 'never execute candidate data';
  const payload = createPlayRegistration(f);
  expect(payload).toMatchObject({ sourceSha: f.run.head_sha, signedAttempt: 1, qualityAttempt: 1,
    signedArtifact: { id: 10 }, qualityArtifact: { id: 11 }, lane });
  expect(payload.candidate.untrustedCommand).toBeUndefined();
});

it('rejects foreign workflows, ordinary QA, changed candidates and missing or failed quality before any registration', () => {
  const changes = [
    f => { f.run.head_repository.full_name = 'attacker/foliole'; },
    f => { f.run.path = '.github/workflows/other.yml'; },
    f => { f.run.display_title = `Dev Quality Check (full) @ ${f.run.head_sha.slice(0, 9)}`; },
    f => { f.run.head_branch = 'dev'; },
    f => { f.candidate.sourceSha = 'd'.repeat(40); },
    f => { f.candidate.phase = 'prepared'; },
    f => { f.candidate.certificateSha256 = 'd'.repeat(64); },
    f => { f.quality.run_attempt = 3; },
    f => { f.quality.lane = 'release-t7'; },
    f => { delete f.quality.stages['t6-android-host']; },
    f => { f.quality.stage_shas['t6-android-host'] = 'd'.repeat(40); },
    f => { f.signedArtifact.expired = true; },
    f => { f.signedArtifact.workflow_run.head_sha = 'd'.repeat(40); },
    f => { f.signedArtifact.name = 'android-play-99-1-signed'; },
    f => { delete f.qualityArtifact.digest; },
    f => { f.jobs[0].conclusion = 'failure'; }
  ];
  for (const change of changes) {
    const f = registrationFixture(); change(f);
    expect(() => createPlayRegistration(f)).toThrow();
  }
});

it.each(['in_progress', 'queued'])('accepts a running source reported as %s', status => {
  const f = registrationFixture('release-t7');
  f.run.status = status;
  expect(verifyPlaySource(f.run)).toBe('release-t7');
});

it.each([
  [{ status: 'pending' }, 'status="pending"'],
  [{ status: 'waiting' }, 'status="waiting"'],
  [{ head_repository: { full_name: 'attacker/foliole' } }, 'head_repository.full_name="attacker/foliole"'],
  [{ id: '42' }, 'id="42"'],
  [{ run_attempt: undefined }, 'run_attempt=undefined']
])('names the offending run field in the refusal for %o', (change, named) => {
  const f = registrationFixture('release-t7');
  Object.assign(f.run, change);
  expect(() => verifyPlaySource(f.run)).toThrow(`run or version identity differs (${named})`);
});

function baselineFixture() {
  const f = registrationFixture('release-t7');
  const sha = f.run.head_sha;
  const base = 'b'.repeat(40);
  const reused = fullChainStages('release-t7').filter(stage => !RELEASE_OWN_STAGES.includes(stage));
  f.quality = createChainVerdict({ selection: RELEASE_OWN_STAGES.join(','), targetSha: sha, runId: '42', runAttempt: 1, lane: 'release-t7',
    needs: Object.fromEntries(RELEASE_OWN_STAGES.map(stage => [stage, { result: 'success', outputs: { accepted_sha: sha } }])),
    reuse: { source: QA_BASELINE_REUSE, run_id: '7', run_attempt: 1, sha: base, changed_files: ['package.json'],
      stages: Object.fromEntries(reused.map(stage => [stage, base])) } });
  f.jobs[0].name = BASELINE_CHAIN_ADMISSION;
  return f;
}

it('registers a release that reused a passed QA baseline and ran its own stages', () => {
  const f = baselineFixture();
  expect(createPlayRegistration(f)).toMatchObject({ lane: 'release-t7', sourceSha: f.run.head_sha, qualityArtifact: { id: 11 } });
});

it.each([
  ['a failed Windows acceptance', f => { f.quality.stages['t6-windows-acceptance'] = 'failure'; }],
  ['a Windows acceptance of another commit', f => { f.quality.stage_shas['t6-windows-acceptance'] = 'b'.repeat(40); }],
  ['Windows acceptance carried from QA', f => { f.quality.reused.stages['t6-windows-acceptance'] = 'b'.repeat(40); }],
  ['a missing QA stage', f => { delete f.quality.reused.stages['t6-android-host']; }],
  ['a QA stage accepted elsewhere', f => { f.quality.reused.stages['t6-android-host'] = 'c'.repeat(40); }],
  ['a failed release check job', f => { f.jobs[0].conclusion = 'failure'; }],
  ['the admission job of a full chain', f => { f.jobs[0].name = 'Full chain / quality-admission / verdict'; }],
  ['a missing release candidate acceptance', f => { f.jobs.pop(); }],
  ['a partial replay', f => { f.quality.kind = 'replay'; }]
])('refuses a baseline release with %s', (_, change) => {
  const f = baselineFixture(); change(f);
  expect(() => createPlayRegistration(f)).toThrow();
});
