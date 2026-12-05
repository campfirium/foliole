// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import { readNewItemLatestStudyDate, readNewItemLatestStudyDateFromPort } from '../../lib/core/database/newItemDiveCap.js';
import { dailyFlowHistoryCommand } from '../../lib/core/flow/dailyFlowHistory.js';
import type { DailyFlowSession } from '../../lib/core/flow/dailyFlowSession.js';
import { allocateNewItemReviewDueDates } from '../../lib/core/review/newItemReviewSlots.js';

import { addNode, now } from './diveDailyFlow.testSupport.js';
import { deepLibrary, schedule } from './diveDeepFlow.testSupport.js';
import { closeLibraries } from './syncLibrary.testSupport.js';

afterEach(closeLibraries);

type Library = Awaited<ReturnType<typeof deepLibrary>>;

/** Creates an unreviewed item the way a client does, with the first study date its Dives allow. */
function createItem(library: Library, id: string, parent = 'topic-a') {
  const latestFirstStudyDate = readNewItemLatestStudyDate(library.peer.driver,
    { parentNodeId: parent, now, newDayStartsAtHour: 4 });
  const [due] = allocateNewItemReviewDueDates({ batchSize: 1, latestFirstStudyDate, newDayStartsAtHour: 4, nodes: [], now });
  addNode(library.peer, id, 5, 'item', parent);
  schedule(library.peer, id, due!);
  return due!;
}

const listed = (library: Library, id: string) =>
  library.peer.db.prepare('SELECT active FROM daily_flow_entries WHERE node_id = ?').get(id) ?? null;

/** Grades whatever the Flow serves until it stops, and returns what was served. */
async function drain(library: Library, start: DailyFlowSession) {
  const served: string[] = [];
  let session = start;
  while (session.currentNodeId && served.length < 20) {
    served.push(session.currentNodeId);
    session = (await library.grade(session, `drain-${served.length}`)).session;
  }
  return served;
}

it('serves an item created during deep dive in the Dive regular list the same day', async () => {
  const library = await deepLibrary();
  await library.target('2026-11-10');
  const opened = (await library.open({ dive: library.dive })).session;
  const due = createItem(library, 'made-today');
  expect(Date.parse(due)).toBeLessThanOrEqual(Date.parse(now));
  const stopped = (await library.grade(opened, 'regular-a')).session;
  expect(listed(library, 'made-today')).toEqual({ active: 1 });
  const next = await library.step(stopped, 'continue');
  expect(next).toMatchObject({ currentNodeId: 'made-today', dive: { phase: 'today' } });
});

it('puts an item made after the regular rounds ahead of the next deep batch', async () => {
  const library = await deepLibrary();
  await library.target('2026-11-10');
  const cleared = await library.clearRegular();
  createItem(library, 'made-today');
  const entered = await library.step(cleared, 'deep');
  expect(entered.currentNodeId).toBe('made-today');
  expect(entered.dive).not.toHaveProperty('phase', 'deep');
});

it('lists it in the global Flow too, and undo of the grade made meanwhile still works', async () => {
  const library = await deepLibrary();
  await library.target('2026-11-10');
  const opened = (await library.open()).session;
  createItem(library, 'made-today');
  const reopened = (await library.open()).session;
  expect(reopened.currentNodeId).toBe(opened.currentNodeId);
  expect(listed(library, 'made-today')).toEqual({ active: 1 });
  expect(await drain(library, reopened)).toContain('made-today');
});

it('lists an item made between opening and grading without disturbing undo', async () => {
  const library = await deepLibrary();
  await library.target('2026-11-10');
  const opened = (await library.open()).session;
  createItem(library, 'made-today');
  const graded = await library.grade(opened, 'graded');
  expect(listed(library, 'made-today')).toEqual({ active: 1 });
  const undone = (await library.commit(dailyFlowHistoryCommand({ session: graded.session, mode: 'undo', now, entry: {
    id: 'graded', type: 'review.grade', nodeId: graded.command.grade!.nodeId,
    beforeReview: graded.before, afterReview: graded.after,
    beforeContext: { reviewSession: graded.source }, afterContext: { reviewSession: graded.session } } }))).session;
  expect(undone.currentNodeId).toBe(opened.currentNodeId);
  expect(listed(library, 'made-today')).toEqual({ active: 1 });
});

it.each([['without', null], ['with', '2026-11-10']])('grades the Dive card after the list is prepared again, %s admission', async (_label, date) => {
  const library = await deepLibrary();
  if (date) await library.target(date);
  const opened = (await library.open({ dive: library.dive })).session;
  createItem(library, 'made-today');
  // The queue list prepares the shared list while the Dive card stays on screen.
  await library.open({ prepareOnly: true });
  const graded = await library.grade(opened, 'graded');
  expect(graded.command.grade!.nodeId).toBe(opened.currentNodeId);
  expect(graded.session.currentNodeId).not.toBe(opened.currentNodeId);
});

it('adds nothing without an enabled Dive', async () => {
  const library = await deepLibrary();
  await library.open();
  const unset = createItem(library, 'no-date');
  await library.target('2026-12-30');
  const early = createItem(library, 'before-enable');
  await library.open();
  expect(Date.parse(unset)).toBeGreaterThan(Date.parse(now));
  expect(Date.parse(early)).toBeGreaterThan(Date.parse(now));
  expect(listed(library, 'no-date')).toBeNull();
  expect(listed(library, 'before-enable')).toBeNull();
});

it('reads the same cap through both database paths', async () => {
  const library = await deepLibrary();
  await library.target('2026-11-10');
  const args = { parentNodeId: 'topic-a', now, newDayStartsAtHour: 4 };
  expect(readNewItemLatestStudyDate(library.peer.driver, args)).toBe('2026-10-20');
  expect(await readNewItemLatestStudyDateFromPort(library.peer.port, args)).toBe('2026-10-20');
  expect(readNewItemLatestStudyDate(library.peer.driver, { ...args, parentNodeId: 'topic-b' })).toBeNull();
  await library.target(null);
  expect(readNewItemLatestStudyDate(library.peer.driver, args)).toBeNull();
});
