// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import { dailyFlowHistoryCommand } from '../../lib/core/flow/dailyFlowHistory.js';
import { loadDailyFlowLearningSnapshot } from '../../lib/core/flow/dailyFlowLearningSnapshot.js';
import { refreshDailyFlowMembership } from '../../lib/core/flow/dailyFlowRefresh.js';
import type { DailyFlowSession } from '../../lib/core/flow/dailyFlowSession.js';
import type { DbPort } from '../../lib/core/sync/dbPort.js';

import { addNode, now, readArgs } from './diveDailyFlow.testSupport.js';
import { deepLibrary, deepSettings, schedule } from './diveDeepFlow.testSupport.js';
import { closeLibraries } from './syncLibrary.testSupport.js';

afterEach(closeLibraries);

const halfHourLater = '2026-10-28T08:30:00.000Z';
type Library = Awaited<ReturnType<typeof deepLibrary>>;

// Only unreviewed cards carry their whole history here, so undo can rebuild them.
function unreviewed(library: Library) {
  schedule(library.peer, 'learned', '2026-10-30T12:00:00.000Z');
  schedule(library.peer, 'later', '2026-11-02T12:00:00.000Z');
  return library;
}

async function enterDeep(library: Library) {
  await library.target('2026-11-10');
  return library.step(await library.clearRegular(), 'deep');
}

/** Replays one grade the way the workspace does: from the contexts on both sides of it. */
async function replay(library: Library, graded: Awaited<ReturnType<Library['grade']>>, current: DailyFlowSession,
  mode: 'undo' | 'redo') {
  const entry = { id: graded.command.opId, type: 'review.grade' as const, nodeId: graded.command.grade!.nodeId,
    beforeReview: graded.before, afterReview: graded.after,
    beforeContext: { reviewSession: graded.source }, afterContext: { reviewSession: graded.session } };
  return (await library.commit(dailyFlowHistoryCommand({ session: current, entry, mode, now }))).session;
}

it('puts a card graded Again back in front once it is due the same day', async () => {
  const library = await deepLibrary();
  const entered = await enterDeep(library);
  const failed = entered.currentNodeId!;
  const next = await library.grade(entered, 'again', { rating: 'Again' });
  expect(next.session.currentNodeId).not.toBe(failed);
  expect(next.session.dive).toMatchObject({ relearnIds: [failed] });
  const returned = await library.grade(next.session, 'other', { at: halfHourLater });
  expect(returned.session).toMatchObject({ currentNodeId: failed, dive: { phase: 'deep' } });
  expect(returned.session.dive).not.toHaveProperty('relearnIds');
  const moved = await library.grade(returned.session, 'second-try', { at: halfHourLater });
  expect(moved.session.currentNodeId).toBe('later');
});

it('waits for a same-day retry after the last batch instead of calling deep dive complete', async () => {
  const library = await deepLibrary();
  schedule(library.peer, 'later', '2026-10-29T10:00:00.000Z', '2026-10-20T12:00:00.000Z');
  for (const id of ['fresh', 'learned', 'b', 'c', 'd']) schedule(library.peer, id, '2026-11-20T12:00:00.000Z', now);
  const entered = await enterDeep(library);
  expect(entered.currentNodeId).toBe('later');
  const stopped = await library.grade(entered, 'last-again', { rating: 'Again' });
  expect(stopped.session).toMatchObject({ currentNodeId: null,
    dive: { phase: 'deep', stop: 'waiting', deepAvailable: true, relearnIds: ['later'] } });
  const early = await library.step(stopped.session, 'deep');
  expect(early).toMatchObject({ currentNodeId: null, dive: { phase: 'deep', stop: 'waiting' } });
  expect((await library.step(early, 'deep', halfHourLater)).currentNodeId).toBe('later');
});

it('undoes and redoes across the end of a batch', async () => {
  const library = unreviewed(await deepLibrary());
  const entered = await enterDeep(library);
  const first = await library.grade(entered, 'one');
  const second = await library.grade(first.session, 'two');
  expect(second.session.currentNodeId).toBe('later');
  const undone = await replay(library, second, second.session, 'undo');
  expect(undone).toMatchObject({ currentNodeId: first.session.currentNodeId,
    dive: { phase: 'deep', memberIds: entered.dive!.memberIds, position: 2 } });
  const redone = await replay(library, second, undone, 'redo');
  expect(redone).toMatchObject({ currentNodeId: 'later', dive: { phase: 'deep', memberIds: ['later'] } });
});

it('undoes the final grade from the completed checkpoint', async () => {
  const library = unreviewed(await deepLibrary());
  let session = await enterDeep(library);
  session = (await library.grade(session, 'one')).session;
  session = (await library.grade(session, 'two')).session;
  const last = await library.grade(session, 'three');
  expect(last.session).toMatchObject({ currentNodeId: null, dive: { stop: 'finished' } });
  expect(await replay(library, last, last.session, 'undo')).toMatchObject({ currentNodeId: 'later',
    dive: { phase: 'deep', stop: null } });
});

it('clears new regular work after a reading round and then computes the batch again from tomorrow', async () => {
  const library = await deepLibrary();
  const entered = await enterDeep(library);
  const done = entered.currentNodeId!;
  const graded = await library.grade(entered, 'before-leaving');
  const rest = await library.grade(graded.session, 'second');
  const finishedBatches = await library.grade(rest.session, 'third');
  const unread = await library.step(finishedBatches.session, 'continue');
  expect(unread).toMatchObject({ currentNodeId: 'topic-a', dive: { phase: 'topics' } });
  const checkpoint = (await library.commit({ opId: 'read-topic', now, token: unread.daily!, sourceSession: unread,
    ...readArgs('topic-a'), readings: [...readArgs('topic-a').readings] })).session;
  expect(checkpoint).toMatchObject({ currentNodeId: null, dive: { phase: 'topics', deepAvailable: true } });
  addNode(library.peer, 'extracted-today', 5, 'item', 'topic-a');
  schedule(library.peer, 'extracted-today', now);
  addNode(library.peer, 'extracted-soon', 5, 'item', 'topic-a');
  schedule(library.peer, 'extracted-soon', '2026-10-29T12:00:00.000Z');
  // Entries created elsewhere join the current day list through the membership refresh a sync round runs.
  await refreshDailyFlowMembership(library.peer.port, now, deepSettings(library.peer.file),
    { learningSnapshot: (db: DbPort, ids?: readonly string[]) => loadDailyFlowLearningSnapshot(db, 'desktop', ids) } as never);
  const regular = await library.step(checkpoint, 'deep');
  expect(regular).toMatchObject({ currentNodeId: 'extracted-today', dive: { phase: 'today' } });
  const cleared = await library.grade(regular, 'regular-new');
  const again = await library.step(cleared.session, 'deep');
  expect(again).toMatchObject({ currentNodeId: 'extracted-soon', dive: { phase: 'deep', memberIds: ['extracted-soon'] } });
  expect(again.dive!.memberIds).not.toContain(done);
});
