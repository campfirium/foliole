/* global console */
import { setTimeout as delay } from 'node:timers/promises';
import { requireSuccess } from './remote-quality-monitor.mjs';

const RETRY_DELAYS_MINUTES = [5, 15, 30, 60];
const PASSING_CONCLUSIONS = new Set(['success', 'neutral', 'skipped']);
const FULL_VERDICT_JOB = 'full-quality / quality-admission / verdict';
const NO_RUNNER = /^The job was not acquired by Runner of type hosted even after multiple attempts\.?$/iu;

async function readAnnotations({ cwd, repo, runner }, jobId) {
  return JSON.parse(await requireSuccess(runner, 'gh', ['api', `repos/${repo}/check-runs/${jobId}/annotations`], { cwd }));
}

function saysNoRunner(annotations) {
  const failures = annotations.filter(annotation => annotation.annotation_level === 'failure');
  return failures.length > 0 && failures.every(annotation => NO_RUNNER.test(annotation.message));
}

const neverStarted = job => ['failure', 'cancelled'].includes(job.conclusion) && !job.runner_id && job.steps?.length === 0;

async function missedHostedRunner(context, job) {
  if (!neverStarted(job)) return false;
  const annotations = await readAnnotations(context, job.id);
  if (annotations.length) return saysNoRunner(annotations);
  // A job copied into a later attempt loses its annotations; the attempt it was queued in still has them.
  const { cwd, repo, runId, runner } = context;
  const pages = JSON.parse(await requireSuccess(runner, 'gh', ['api', '--paginate', '--slurp',
    `repos/${repo}/actions/runs/${runId}/jobs?per_page=100&filter=all`], { cwd }));
  const queued = pages.flatMap(page => page.jobs).filter(other => other.id !== job.id && other.name === job.name
    && other.started_at === job.started_at && neverStarted(other));
  for (const other of queued) if (saysNoRunner(await readAnnotations(context, other.id))) return true;
  return false;
}

// `missed` never got a hosted runner; `ran` failed on one. The full verdict fails with either, so it is left out.
async function classifyFailures(result, context) {
  const none = { missed: [], ran: [] };
  if (!result.failed || result.run?.conclusion !== 'failure'
    || !Number.isInteger(result.run.run_attempt) || result.run.run_attempt < 1) return none;
  if (!result.jobs.length || result.jobs.some(job => job.status !== 'completed')) return none;
  const failed = result.jobs.filter(job => !PASSING_CONCLUSIONS.has(job.conclusion) && job.name !== FULL_VERDICT_JOB);
  const flags = await Promise.all(failed.map(job => missedHostedRunner(context, job)));
  return { missed: failed.filter((_, index) => flags[index]), ran: failed.filter((_, index) => !flags[index]) };
}

async function readCurrentRun({ cwd, repo, runner, runId, targetSha, branch }) {
  const run = JSON.parse(await requireSuccess(runner, 'gh', ['api',
    `repos/${repo}/actions/runs/${runId}`], { cwd }));
  if (run.head_sha !== targetSha || run.head_branch !== branch) {
    throw new Error('QA run identity changed while waiting to retry runner allocation');
  }
  return run;
}

/**
 * Requeues jobs that never got a hosted runner until each one has run, however many attempts that takes.
 * A failure that did run ends the wait so its repair can start, unless `alongsideFailures` is set: then only the
 * missing jobs are requeued, one per attempt, and the failures that ran are never repeated.
 */
export async function waitForQaWithRunnerRetries({ monitor, retryWait = delay, assertCandidate,
  targetSha, branch, alongsideFailures = false, ...options }) {
  const { cwd, repo, runner, runId } = options;
  const misses = new Map();
  let minimumAttempt;
  while (true) {
    const result = await monitor({ ...options, minimumAttempt });
    const { missed, ran } = await classifyFailures(result, options);
    if (missed.length && ran.length && !alongsideFailures) {
      console.log(`[qa-quality] ${missed.length} job(s) never got a hosted runner: ${missed.map(job => job.name).join(', ')}`);
    }
    if (!missed.length || (ran.length && !alongsideFailures)) return result;
    const attempt = result.run.run_attempt;
    const missCount = job => misses.get(job.name) ?? 0;
    const next = missed.reduce((least, job) => (missCount(job) < missCount(least) ? job : least));
    for (const job of ran.length ? [next] : missed) misses.set(job.name, missCount(job) + 1);
    const minutes = RETRY_DELAYS_MINUTES[Math.min(missCount(next), RETRY_DELAYS_MINUTES.length) - 1];
    const remaining = Math.max(0, minutes * 60_000 - Math.max(0, Date.now() - Date.parse(result.run.updated_at)));
    console.log(`[qa-quality] ${missed.length} job(s) missed a hosted runner in attempt ${attempt}; retry after ${minutes}m backoff`);
    await retryWait(Number.isFinite(remaining) ? remaining : minutes * 60_000);
    await assertCandidate();
    const current = await readCurrentRun({ ...options, targetSha, branch });
    if (current.run_attempt !== attempt || current.status !== 'completed' || current.conclusion !== 'failure') continue;
    await requireSuccess(runner, 'gh', ran.length
      ? ['api', '--method', 'POST', `repos/${repo}/actions/jobs/${next.id}/rerun`]
      : ['run', 'rerun', String(runId), '-R', repo, '--failed'], { cwd });
    minimumAttempt = attempt + 1;
  }
}
