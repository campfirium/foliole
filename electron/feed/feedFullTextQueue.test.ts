// @vitest-environment node

import { expect, it } from 'vitest';

import {
  createFeedFullTextQueue,
  FEED_FULL_TEXT_SITE_GAP_MS,
  type FeedFullTextJob,
  type FeedFullTextRunOutcome
} from './feedFullTextQueue.js';

/** A clock the test moves by hand; due timers fire as it moves. */
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; run: () => void }>();
  return {
    clearTimeout: (handle: unknown) => { timers.delete(handle as number); },
    now: () => now,
    setTimeout: (run: () => void, delayMs: number) => {
      const id = nextId++;
      timers.set(id, { at: now + delayMs, run });
      return id;
    },
    async advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].run();
        await flush();
      }
      now = until;
      await flush();
    }
  };
}

async function flush() {
  for (let index = 0; index < 10; index += 1) await Promise.resolve();
}

/** Each started job waits until the test finishes it. */
function harness(random = () => 0) {
  const clock = fakeClock();
  const started: { at: number; job: FeedFullTextJob }[] = [];
  const open = new Map<string, (outcome: FeedFullTextRunOutcome<string>) => void>();
  const queue = createFeedFullTextQueue<string>({
    clock,
    random,
    run: (job) => new Promise((resolve) => {
      started.push({ at: clock.now(), job });
      open.set(job.itemId, resolve);
    })
  });
  const finish = async (itemId: string, outcome: FeedFullTextRunOutcome<string> = { kind: 'done', result: `ok:${itemId}` }) => {
    open.get(itemId)!(outcome);
    open.delete(itemId);
    await flush();
  };
  return { clock, finish, queue, started };
}

it('asks one site at a time, at least ten seconds apart with jitter', async () => {
  const { clock, finish, queue, started } = harness(() => 0.5);
  const first = queue.enqueue({ host: 'a.example', itemId: '1', manual: false });
  void queue.enqueue({ host: 'a.example', itemId: '2', manual: false });
  await flush();
  expect(started.map((entry) => entry.job.itemId)).toEqual(['1']);
  await finish('1');
  await expect(first).resolves.toBe('ok:1');
  await clock.advance(FEED_FULL_TEXT_SITE_GAP_MS);
  expect(started).toHaveLength(1);
  await clock.advance(2_500);
  expect(started.map((entry) => [entry.job.itemId, entry.at])).toEqual([['1', 0], ['2', 12_500]]);
});

it('runs different sites side by side, never more than three at once', async () => {
  const { finish, queue, started } = harness();
  for (const host of ['a', 'b', 'c', 'd']) void queue.enqueue({ host: `${host}.example`, itemId: host, manual: false });
  await flush();
  expect(started.map((entry) => entry.job.itemId)).toEqual(['a', 'b', 'c']);
  await finish('b');
  expect(started.map((entry) => entry.job.itemId)).toEqual(['a', 'b', 'c', 'd']);
});

it('puts a requested post ahead of automatic ones but still waits for its site', async () => {
  const { clock, finish, queue, started } = harness();
  void queue.enqueue({ host: 'a.example', itemId: 'auto-1', manual: false });
  void queue.enqueue({ host: 'a.example', itemId: 'auto-2', manual: false });
  void queue.enqueue({ host: 'a.example', itemId: 'asked', manual: true });
  await flush();
  await finish('auto-1');
  await clock.advance(FEED_FULL_TEXT_SITE_GAP_MS - 1);
  expect(started.map((entry) => entry.job.itemId)).toEqual(['auto-1']);
  await clock.advance(1);
  expect(started.map((entry) => entry.job.itemId)).toEqual(['auto-1', 'asked']);
});

it('moves a post already waiting forward when asked for, and joins its request', async () => {
  const { finish, queue, started } = harness();
  void queue.enqueue({ host: 'b.example', itemId: 'busy', manual: false });
  void queue.enqueue({ host: 'a.example', itemId: 'running', manual: false });
  void queue.enqueue({ host: 'c.example', itemId: 'other', manual: false });
  void queue.enqueue({ host: 'd.example', itemId: 'waiting', manual: false });
  void queue.enqueue({ host: 'e.example', itemId: 'target', manual: false });
  const asked = queue.enqueue({ host: 'e.example', itemId: 'target', manual: true });
  await flush();
  expect(queue.pendingCount()).toBe(2);
  await finish('running');
  expect(started.at(-1)!.job).toEqual({ host: 'e.example', itemId: 'target', manual: true });
  await finish('target');
  await expect(asked).resolves.toBe('ok:target');
});

it('waits as long as the site asks after HTTP 429, then tries again', async () => {
  const { clock, finish, queue, started } = harness();
  const result = queue.enqueue({ host: 'a.example', itemId: '1', manual: true });
  await flush();
  await finish('1', { kind: 'rate-limited', result: 'limited', retryAfterMs: 120_000 });
  await clock.advance(119_999);
  expect(started).toHaveLength(1);
  await clock.advance(1);
  expect(started).toHaveLength(2);
  await finish('1');
  await expect(result).resolves.toBe('ok:1');
});

it('gives up after the site keeps answering HTTP 429', async () => {
  const { clock, finish, queue } = harness();
  const result = queue.enqueue({ host: 'a.example', itemId: '1', manual: true });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await flush();
    await finish('1', { kind: 'rate-limited', result: 'limited', retryAfterMs: null });
    await clock.advance(60 * 60 * 1000);
  }
  await expect(result).resolves.toBe('limited');
});
