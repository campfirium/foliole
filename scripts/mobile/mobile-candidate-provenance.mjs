import { QA_BASELINE_REUSE, RELEASE_LANE, fullChainStages, stagesVerdict, validateChainReuse } from '../quality/chain-verdict.mjs';
import { verifyPlayCandidate } from '../android/play-distribution.mjs';
import { parseRemoteQualityRun } from '../quality/remote-quality-run-title.mjs';
import { verifyPlayDexIdentity } from '../android/play-dex-identity.mjs';

export const MOBILE_REPOSITORY = 'campfirium/foliole';
export const MOBILE_TASK = 'foliole-mobile-candidate';
export const PLAY_CANDIDATE_ENVIRONMENT = 'foliole-play-beta';
// The release chain that wrote the receipt: every stage in this run, or only the stages a reused QA baseline leaves to it.
const RELEASE_CHAIN_ADMISSION = 'Full chain / quality-admission / verdict';
export const BASELINE_CHAIN_ADMISSION = 'Release checks for reused QA / quality-admission / verdict';
const fail = message => { throw new Error(`Mobile candidate registration refused: ${message}`); };
const UPLOAD_CERTIFICATE = '3A:63:39:38:11:29:26:8C:65:1A:97:3F:A4:FF:A2:4F:F2:E3:E6:B3:32:F2:28:E4:E1:E0:AB:02:AF:BE:18:0B';

// The run status aggregates all jobs: a run reads 'queued' while some of its jobs execute and a
// sibling still waits to start, so a running job may observe either value about its own run.
// 'pending' and 'waiting' have not been observed alongside a running job and stay refused.
export const PLAY_ACTIVE_RUN_STATUSES = Object.freeze(['in_progress', 'queued']);

// Names each failed [field, actual value, accepted] check so a refusal is diagnosable from its log.
export function differingRunFields(checks) {
  return checks.filter(([, , accepted]) => !accepted)
    .map(([field, value]) => `${field}=${JSON.stringify(value) ?? 'undefined'}`).join(', ');
}

export function verifyPlaySourceIdentity(run) {
  const repository = run?.head_repository?.full_name;
  const differing = differingRunFields([
    ['head_repository.full_name', repository, repository === MOBILE_REPOSITORY],
    ['id', run?.id, Number.isSafeInteger(run?.id)],
    ['run_attempt', run?.run_attempt, Number.isSafeInteger(run?.run_attempt)],
    ['status', run?.status, [...PLAY_ACTIVE_RUN_STATUSES, 'completed'].includes(run?.status)]
  ]);
  if (differing) fail(`run or version identity differs (${differing})`);
  const release = run.head_branch === 'release' && run.path === '.github/workflows/t7-release.yml' &&
    ['push', 'workflow_dispatch'].includes(run.event);
  const remote = parseRemoteQualityRun(run);
  const qa = run.head_branch === 'review' && run.path === '.github/workflows/remote-quality.yml' &&
    run.event === 'workflow_dispatch' && remote?.scope === 'full' &&
    remote.mobileDistribution === 'android' && remote.testedSha === run.head_sha;
  if (!release && !qa) fail('not an authorized release or explicit Android full QA');
  return release ? 'release-t7' : 'dev-remote';
}

export function verifyPlaySource(run) {
  const lane = verifyPlaySourceIdentity(run);
  if (run.status === 'completed' && !['success', 'failure'].includes(run.conclusion)) fail(`source run was cancelled or expired (conclusion=${JSON.stringify(run.conclusion)})`);
  return lane;
}

function artifactFact(artifact, name, run) {
  if (!artifact || artifact.expired || artifact.name !== name ||
      String(artifact.workflow_run?.id) !== String(run.id) ||
      artifact.workflow_run.head_sha !== run.head_sha || !Number.isSafeInteger(artifact.id) ||
      !/^sha256:[a-f\d]{64}$/u.test(artifact.digest ?? '')) fail('artifact provenance differs');
  return { id: artifact.id, name: artifact.name, digest: artifact.digest };
}

export function verifyPlayQuality({ run, qualityArtifact, quality, jobs }) {
  const lane = verifyPlaySource(run);
  if (!Number.isSafeInteger(quality?.run_attempt) || quality.run_attempt > run.run_attempt ||
      String(quality.run_id) !== String(run.id) || quality.kind !== 'full' || quality.lane !== lane ||
      quality.target_sha !== run.head_sha || quality.accepted_sha !== run.head_sha || quality.verdict !== 'passed') {
    fail('full quality identity differs');
  }
  const accepted = artifactFact(qualityArtifact, `chain-verdict-${run.id}-${quality.run_attempt}`, run);
  const stages = fullChainStages(lane);
  const needs = Object.fromEntries(stages.map(stage => [stage, {
    result: quality.stages?.[stage], outputs: { accepted_sha: quality.stage_shas?.[stage] }
  }]));
  // A release may carry stages accepted on an ancestor: by its failed predecessor when only test
  // files changed since, or by a passed QA full chain when only release content did. The release
  // workflow decides which applies and records it; other lanes never carry reuse.
  let reusedShas = {};
  if (quality.reused !== undefined) {
    if (lane !== RELEASE_LANE) fail('only release quality may reuse stages');
    try {
      reusedShas = validateChainReuse(quality.reused, { lane, targetSha: run.head_sha,
        rerunStages: stages.filter(stage => !(stage in quality.reused.stages)) });
    } catch (error) {
      fail(`reused quality is invalid: ${error.message}`);
    }
  }
  if (stagesVerdict(stages, needs, run.head_sha, reusedShas) !== 'passed') fail('full quality did not accept the source');
  const releaseAdmission = quality.reused?.source === QA_BASELINE_REUSE ? BASELINE_CHAIN_ADMISSION : RELEASE_CHAIN_ADMISSION;
  const admission = lane === RELEASE_LANE ? releaseAdmission : 'full-quality / quality-admission / verdict';
  if (!jobs.some(job => job.name === admission && job.conclusion === 'success')) fail('quality admission did not succeed');
  if (lane === 'release-t7' && !jobs.some(job =>
    job.name === 'Release candidate quality / Release candidate quality' && job.conclusion === 'success')) {
    fail('release candidate acceptance did not succeed');
  }
  return { lane, accepted };
}

export function createPlayRegistration({ run, signedArtifact, qualityArtifact, quality, jobs, candidate, registrarSha }) {
  const { lane, accepted } = verifyPlayQuality({ run, qualityArtifact, quality, jobs });
  verifyPlayCandidate(candidate, { sourceSha: run.head_sha, runId: String(run.id), version: candidate.version });
  if (candidate.schemaVersion === 2 && candidate.editId !== undefined) fail('prebuilt signed candidate must not own an upload edit');
  if (candidate.phase !== 'signed' || !/^\d+\.\d+\.\d+$/u.test(candidate.version ?? '') ||
      !/^[a-f\d]{64}$/u.test(candidate.aabSha256 ?? '') || candidate.certificateSha256 !== UPLOAD_CERTIFICATE) {
    fail('a signed original upload candidate is required');
  }
  const signedAttempt = Number(signedArtifact?.name?.match(/^android-play-\d+-([1-9]\d*)-signed$/u)?.[1]);
  if (!signedAttempt || signedAttempt > run.run_attempt || quality.run_attempt > signedAttempt) fail('signed attempt is invalid');
  const signed = artifactFact(signedArtifact, `android-play-${run.id}-${signedAttempt}-signed`, run);
  const original = Object.fromEntries(['schemaVersion', 'sourceSha', 'acceptedSha', 'version', 'runId',
    'packageName', 'track', 'editId', 'expiryTimeSeconds', 'versionCode', 'historyVersionCode',
    'aabSha256', 'certificateSha256', 'phase'].filter(key => candidate[key] !== undefined).map(key => [key, candidate[key]]));
  const result = { schemaVersion: 1, kind: MOBILE_TASK, platform: 'android', repository: MOBILE_REPOSITORY,
    lane, sourceSha: run.head_sha, runId: String(run.id), signedAttempt,
    workflow: run.path, signedArtifact: signed, qualityArtifact: accepted, qualityAttempt: quality.run_attempt,
    candidate: original, dexSha256: candidate.dexSha256, registrarSha };
  return verifyMobileRegistrationPayload(result);
}

export function verifyMobileRegistrationPayload(payload) {
  if (payload?.schemaVersion !== 1 || payload.kind !== MOBILE_TASK || payload.platform !== 'android' ||
      payload.repository !== MOBILE_REPOSITORY || !['dev-remote', 'release-t7'].includes(payload.lane) ||
      !/^[a-f\d]{40}$/u.test(payload.registrarSha ?? '') ||
      !/^[1-9]\d*$/u.test(payload.runId ?? '') || !Number.isSafeInteger(payload.signedAttempt) ||
      !Number.isSafeInteger(payload.qualityAttempt) || payload.qualityAttempt < 1 ||
      payload.signedAttempt < payload.qualityAttempt) fail('persisted origin is invalid');
  verifyPlayCandidate(payload.candidate, { sourceSha: payload.sourceSha, runId: payload.runId,
    version: payload.candidate?.version });
  verifyPlayDexIdentity(payload.dexSha256, payload.dexSha256);
  if (payload.candidate.schemaVersion === 2 && payload.candidate.editId !== undefined) fail('prebuilt persisted candidate must not own an upload edit');
  if (payload.candidate.phase !== 'signed' || !/^\d+\.\d+\.\d+$/u.test(payload.candidate.version ?? '') ||
      payload.candidate.certificateSha256 !== UPLOAD_CERTIFICATE ||
      !/^[a-f\d]{64}$/u.test(payload.candidate.aabSha256 ?? '')) fail('persisted signed candidate is invalid');
  const workflow = payload.lane === 'release-t7' ? '.github/workflows/t7-release.yml' : '.github/workflows/remote-quality.yml';
  if (payload.workflow !== workflow) fail('persisted workflow differs');
  for (const [artifact, name] of [[payload.signedArtifact, `android-play-${payload.runId}-${payload.signedAttempt}-signed`],
    [payload.qualityArtifact, `chain-verdict-${payload.runId}-${payload.qualityAttempt}`]]) {
    if (!Number.isSafeInteger(artifact?.id) || artifact.name !== name ||
        !/^sha256:[a-f\d]{64}$/u.test(artifact.digest ?? '')) fail('persisted artifact identity differs');
  }
  return payload;
}
