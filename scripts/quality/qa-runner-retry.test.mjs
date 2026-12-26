// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { waitForQaWithRunnerRetries } from './qa-runner-retry.mjs';

const targetSha = 'd'.repeat(40);
const repo = 'example/foliole';
const runId = 42;
const noRunner = { id: 7, name: 'iOS app compile', status: 'completed', conclusion: 'cancelled', runner_id: 0, steps: [] };
const verdict = { id: 8, name: 'full-quality / quality-admission / verdict', status: 'completed', conclusion: 'failure' };
const missingAnnotation = { annotation_level: 'failure', message: 'The job was not acquired by Runner of type hosted even after multiple attempts' };

function fixture({ failedAttempts = 1, jobs = [noRunner, verdict], annotations = [missingAnnotation] } = {}) {
  let attempt = 1;
  const current = () => ({ head_sha: targetSha, head_branch: 'review', run_attempt: attempt,
    status: 'completed', conclusion: attempt <= failedAttempts ? 'failure' : 'success', updated_at: new Date().toISOString() });
  const monitor = vi.fn(async ({ minimumAttempt }) => {
    if (minimumAttempt) expect(attempt).toBe(minimumAttempt);
    return { failed: attempt <= failedAttempts, jobs, run: current() };
  });
  const runner = vi.fn(async (command, args) => {
    expect(command).toBe('gh');
    if (args[0] === 'run') {
      expect(args).toEqual(['run', 'rerun', String(runId), '-R', repo, '--failed']);
      attempt++;
      return { code: 0, stdout: '' };
    }
    const data = args[1].endsWith('/annotations') ? annotations : current();
    return { code: 0, stdout: JSON.stringify(data) };
  });
  return { monitor, runner, retryWait: vi.fn(async () => {}), assertCandidate: vi.fn(),
    cwd: '/qa', branch: 'review', repo, targetSha, runId };
}

it('keeps rerunning only failed jobs on the same run and backs off past three attempts', async () => {
  const options = fixture({ failedAttempts: 5 });
  expect((await waitForQaWithRunnerRetries(options)).run.run_attempt).toBe(6);
  expect(options.runner.mock.calls.filter(([, args]) => args[0] === 'run')).toHaveLength(5);
  expect(options.retryWait.mock.calls.map(([ms]) => Math.round(ms / 60_000))).toEqual([5, 15, 30, 60, 60]);
});

it.each([
  { jobs: [noRunner, verdict, { ...noRunner, id: 9, conclusion: 'failure', runner_id: 3, steps: [{ name: 'Compile' }] }] },
  { annotations: [{ annotation_level: 'failure', message: 'Cancelled by maintainer' }] },
  { jobs: [verdict] }
])('keeps failures without positive runner-allocation evidence terminal', async (overrides) => {
  const options = fixture(overrides);
  expect((await waitForQaWithRunnerRetries(options)).failed).toBe(true);
  expect(options.retryWait).not.toHaveBeenCalled();
  expect(options.runner.mock.calls.some(([, args]) => args[0] === 'run')).toBe(false);
});

it('checks ownership again after the backoff before retrying', async () => {
  const options = fixture();
  options.assertCandidate.mockImplementation(() => { throw new Error('QA candidate changed'); });
  await expect(waitForQaWithRunnerRetries(options)).rejects.toThrow('QA candidate changed');
  expect(options.runner.mock.calls.some(([, args]) => args[0] === 'run')).toBe(false);
});

const realFailure = { id: 9, name: 'Ubuntu first', status: 'completed', conclusion: 'failure', runner_id: 3, steps: [{ name: 'Test' }] };

/** A run with one real failure and jobs that get a runner only after the given number of requeues. */
function mixedFixture(requeuesNeeded) {
  let attempt = 1;
  const reruns = [];
  const count = name => reruns.filter(other => other === name).length;
  const job = (name, index) => ({ ...noRunner, id: attempt * 100 + index, name, started_at: `${name}-${count(name)}`,
    ...(count(name) < requeuesNeeded[name] ? {} : { conclusion: 'success', runner_id: 5, steps: [{ name: 'Run' }] }) });
  const jobs = () => [...Object.keys(requeuesNeeded).map(job), realFailure, verdict];
  let history = jobs();
  // Only the attempt a job was queued in keeps its annotation; copies in later attempts lose it.
  const annotated = new Set(history.map(({ id }) => id));
  const run = () => ({ head_sha: targetSha, head_branch: 'review', run_attempt: attempt, status: 'completed',
    conclusion: 'failure', updated_at: new Date().toISOString() });
  const runner = vi.fn(async (command, args) => {
    const target = args.at(-1);
    const reply = data => ({ code: 0, stdout: JSON.stringify(data) });
    const id = Number(target.split('/').at(-2));
    if (target.endsWith('/rerun')) {
      const { name } = jobs().find(item => item.id === id);
      reruns.push(name);
      attempt++;
      history = [...history, ...jobs()];
      annotated.add(jobs().find(item => item.name === name).id);
      return reply({});
    }
    if (target.endsWith('/annotations')) return reply(annotated.has(id) ? [missingAnnotation] : []);
    if (target.includes('filter=all')) return reply([{ jobs: history }]);
    return reply(run());
  });
  return { reruns, options: { monitor: vi.fn(async () => ({ failed: true, jobs: jobs(), run: run() })), runner,
    retryWait: vi.fn(async () => {}), assertCandidate: vi.fn(), cwd: '/qa', branch: 'review', repo, targetSha, runId } };
}

it('requeues every missing job next to a real failure until each has run, without repeating that failure', async () => {
  const { options, reruns } = mixedFixture({ 'iOS one': 2, 'iOS two': 6 });
  const result = await waitForQaWithRunnerRetries({ ...options, alongsideFailures: true });
  expect(result.jobs.filter(job => job.conclusion !== 'success').map(job => job.name)).toEqual(['Ubuntu first', verdict.name]);
  expect(reruns.filter(name => name === 'iOS one')).toHaveLength(2);
  expect(reruns.filter(name => name === 'iOS two')).toHaveLength(6);
  expect(reruns.slice(0, 2)).toEqual(['iOS one', 'iOS two']);
});

it('stops requeuing when the caller has moved on', async () => {
  const { options, reruns } = mixedFixture({ 'iOS one': 3 });
  options.assertCandidate.mockImplementation(async () => { throw new Error('newer run'); });
  await expect(waitForQaWithRunnerRetries({ ...options, alongsideFailures: true })).rejects.toThrow('newer run');
  expect(reruns).toEqual([]);
});
