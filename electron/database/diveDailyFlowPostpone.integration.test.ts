// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import type { DailyFlowCommitArgs } from '../../lib/core/flow/dailyFlowContract.js';
import type { DailyFlowSession } from '../../lib/core/flow/dailyFlowSession.js';
import { readDailyFlow } from '../../lib/core/flow/dailyFlowStorage.js';

import { now, readArgs, reading, setup } from './diveDailyFlow.testSupport.js';
import { closeLibraries } from './syncLibrary.testSupport.js';

afterEach(closeLibraries);

const inTwoWeeks = '2026-11-11T08:00:00.000Z';
const postponed = { ...reading, nextAt: inTwoWeeks, repetitionCount: 0 };

function postpone(source: DailyFlowSession, nodeId: string, nextAt = inTwoWeeks): DailyFlowCommitArgs {
  return { opId: `postpone-${nodeId}`, now, token: source.daily!, sourceSession: source,
    readings: [{ nodeId, before: null, after: { ...postponed, nextAt } }] };
}

function read(source: DailyFlowSession, before: typeof postponed | null = null): DailyFlowCommitArgs {
  const nodeId = source.currentNodeId!;
  return { opId: `read-${nodeId}`, now, token: source.daily!, sourceSession: source, readingAction: 'read',
    readings: [{ ...readArgs(nodeId).readings[0], before }] };
}

function history(mode: 'undo' | 'redo', target: DailyFlowCommitArgs, shown: DailyFlowSession, after: DailyFlowSession): DailyFlowCommitArgs {
  const before = target.sourceSession!;
  return { opId: `${mode}-${target.opId}`, now, token: shown.daily!, sourceSession: shown, historyMode: mode,
    historyTargetOpId: target.opId, historySourceSession: mode === 'undo' ? after : before,
    nextSession: mode === 'undo' ? before : after,
    readings: target.readings!.map(value => mode === 'undo' ? { ...value, before: value.after, after: value.before } : value) };
}

async function startDive() {
  const library = await setup('topic');
  const global = (await library.open()).session;
  const dive = library.scope(['a', 'b', 'c', 'd']);
  const session = (await library.open({ dive })).session;
  const other = ['a', 'b', 'c', 'd'].filter(id => id !== session.currentNodeId);
  return { ...library, global, dive, session, other, stored: async () => (await readDailyFlow(library.peer.port))!.session,
    readingOf: async (id: string) => (await library.facts()).nodesById[id]!.reading };
}

it('postpones the current Dive Topic, shows the next one, and undoes and redoes it', async () => {
  const { commit, session, global, readingOf, stored } = await startDive();
  const current = session.currentNodeId!;
  const command = postpone(session, current);
  const result = await commit(command);

  expect((await readingOf(current))?.nextAt).toBe(inTwoWeeks);
  expect(result.session.currentNodeId).not.toBe(current);
  expect(result.session).toMatchObject({ currentNodeId: expect.any(String), dive: { phase: 'initial', stop: null } });
  expect(await stored()).toMatchObject({ currentNodeId: global.currentNodeId, readTopicCount: 0 });
  expect(await commit(command)).toMatchObject({ replayed: true, session: { currentNodeId: result.session.currentNodeId } });

  const undo = await commit(history('undo', command, result.session, result.session));
  expect(undo.session.currentNodeId).toBe(current);
  expect(await readingOf(current)).toBeNull();
  const redo = await commit(history('redo', command, undo.session, result.session));
  expect(redo.session.currentNodeId).toBe(result.session.currentNodeId);
  expect((await readingOf(current))?.nextAt).toBe(inTwoWeeks);
});

it('keeps the current Dive Topic while another Topic is postponed, undone and redone', async () => {
  const { commit, session, other, readingOf } = await startDive();
  const current = session.currentNodeId;
  const command = postpone(session, other[0]!);
  const result = await commit(command);
  expect(result.session.currentNodeId).toBe(current);
  expect((await readingOf(other[0]!))?.nextAt).toBe(inTwoWeeks);
  expect(await commit(command)).toMatchObject({ replayed: true, session: { currentNodeId: current } });

  const undo = await commit(history('undo', command, result.session, result.session));
  expect(undo.session.currentNodeId).toBe(current);
  const redo = await commit(history('redo', command, undo.session, result.session));
  expect(redo.session.currentNodeId).toBe(current);
  const seen = [current];
  let next = (await commit(read(redo.session))).session;
  while (next.currentNodeId) {
    seen.push(next.currentNodeId);
    next = (await commit(read(next))).session;
  }
  expect(seen.sort()).toEqual([current, ...other.slice(1)].sort());
});

it('stays on a Dive Topic postponed by zero that is still due, then continues with the rest', async () => {
  const { commit, open, dive, session, other } = await startDive();
  const current = session.currentNodeId!;
  const result = await commit(postpone(session, current, now));
  expect(result.session.currentNodeId).toBe(current);
  expect((await open({ dive, seed: result.session })).session.currentNodeId).toBe(current);

  const seen: string[] = [];
  let next = (await commit(read(result.session, { ...postponed, nextAt: now }))).session;
  while (next.currentNodeId) {
    seen.push(next.currentNodeId);
    next = (await commit(read(next))).session;
  }
  expect(seen.sort()).toEqual([...other].sort());
});

it('moves past a Topic postponed in the unread part of a Dive', async () => {
  const { commit, open, facts, scope } = await setup('topic');
  await open();
  const dive = scope(['a', 'b']);
  let session = (await open({ dive })).session;
  const queued = [session.currentNodeId!];
  session = (await commit(postpone(session, queued[0]!))).session;
  queued.push(session.currentNodeId!);
  session = (await commit(postpone(session, queued[1]!))).session;
  expect(session).toMatchObject({ currentNodeId: null, dive: { phase: 'initial', stop: 'finished' } });

  while (session.dive!.phase !== 'topics') session = (await open({ dive, seed: session, diveStep: 'continue' })).session;
  const first = session.currentNodeId!;
  const later = '2026-11-25T08:00:00.000Z';
  const result = await commit({ ...postpone(session, first, later), opId: 'postpone-unread',
    readings: [{ nodeId: first, before: postponed, after: { ...postponed, nextAt: later } }] });
  expect((await facts()).nodesById[first]!.reading?.nextAt).toBe(later);
  expect(result.session.currentNodeId).toBe(queued.find(id => id !== first));
});

it('postpones a Topic from the list while a Dive waits at the end of a part', async () => {
  const { commit, open, scope, facts } = await setup('topic');
  await open();
  const start = (await open({ dive: scope(['a']) })).session;
  const stop = (await commit(read(start))).session;
  expect(stop).toMatchObject({ currentNodeId: null, dive: { stop: 'finished' } });
  const result = await commit(postpone(stop, 'b'));
  expect(result.session).toMatchObject({ currentNodeId: null, dive: { phase: 'initial', stop: 'finished' } });
  expect((await facts()).nodesById.b!.reading?.nextAt).toBe(inTwoWeeks);
});
