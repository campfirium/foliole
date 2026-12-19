/* global console, setTimeout */

const PASSING_JOB_CONCLUSIONS = new Set(['neutral', 'skipped', 'success']);
const POLL_INTERVAL_MS = 15_000;

const READ_RETRY_DELAYS_MS = [5_000, 15_000, 45_000];
const DROPPED_CONNECTION = /\bEOF\b|connection (?:reset|refused)|i\/o timeout|TLS handshake timeout|HTTP 50[234]/iu;

// Only known reads are repeated: a dropped connection leaves a write in an unknown state.
function isRead(args) {
  if (args[0] === 'api') return !args.some((arg) => /^(?:-f|-F|-X|--field|--raw-field|--input|--method)$/u.test(arg));
  return ['view', 'list', 'status'].includes(args[1]);
}

function isRetryableRead(command, args, output) {
  if (command !== 'gh' || !isRead(args)) return false;
  // Offline, `gh auth status` reports a good token as invalid.
  return DROPPED_CONNECTION.test(output) || (args[0] === 'auth' && /is invalid/iu.test(output));
}

export async function requireSuccess(runner, command, args, options = {}) {
  const { retryWait = (duration) => new Promise((resolve) => setTimeout(resolve, duration)), ...rest } = options;
  let result = await runner(command, args, rest);
  for (const delay of READ_RETRY_DELAYS_MS) {
    if (result.code === 0 || !isRetryableRead(command, args, `${result.stderr}${result.stdout}`)) break;
    await retryWait(delay);
    result = await runner(command, args, rest);
  }
  if (result.code !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr || result.stdout}`.trim());
  }
  return result.stdout.trim();
}

function parseJobs(value) {
  const parsed = JSON.parse(value);
  const pages = Array.isArray(parsed) ? parsed : [parsed];
  if (pages.some((page) => !Array.isArray(page.jobs))) {
    throw new Error('GitHub jobs response did not contain a jobs array');
  }
  return pages.flatMap((page) => page.jobs);
}

function parseWorkflowRun(value) {
  const parsed = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('GitHub workflow run response was not an object');
  }
  return parsed;
}

function isFailedJob(job) {
  return job.status === 'completed' && !PASSING_JOB_CONCLUSIONS.has(job.conclusion);
}

async function emitFailedJobLog(runner, repo, job, cwd) {
  console.error(`[remote-quality] failed job: ${job.name} (${job.html_url ?? job.id})`);
  return runner('gh', [
    'api', '-H', 'X-GitHub-Api-Version: 2026-03-10',
    `repos/${repo}/actions/jobs/${job.id}/logs`
  ], { capture: false, cwd });
}

export async function monitorRemoteQualityJobs(options) {
  const { cwd, repo, runId, runner } = options;
  const pollIntervalMs = options.pollIntervalMs ?? POLL_INTERVAL_MS;
  const wait = options.wait ?? ((duration) => new Promise((resolve) => setTimeout(resolve, duration)));
  const emittedFailures = new Set();
  while (true) {
    const [runStdout, jobsStdout] = await Promise.all([
      requireSuccess(runner, 'gh', [
        'api', '-H', 'X-GitHub-Api-Version: 2026-03-10',
        `repos/${repo}/actions/runs/${runId}`
      ], { cwd }),
      requireSuccess(runner, 'gh', [
        'api', '-H', 'X-GitHub-Api-Version: 2026-03-10',
        '--paginate', '--slurp', `repos/${repo}/actions/runs/${runId}/jobs?per_page=100`
      ], { cwd })
    ]);
    const run = parseWorkflowRun(runStdout);
    const jobs = parseJobs(jobsStdout);
    for (const job of jobs.filter(isFailedJob)) {
      if (emittedFailures.has(job.id) || (!job.runner_id && job.steps?.length === 0)) continue;
      const log = await emitFailedJobLog(runner, repo, job, cwd);
      if (log.code === 0) emittedFailures.add(job.id);
    }
    if (run.status === 'completed' && (!options.minimumAttempt || run.run_attempt >= options.minimumAttempt)) {
      return { failed: run.conclusion !== 'success', jobs, run };
    }
    await wait(pollIntervalMs);
  }
}
