// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let root = '';
vi.mock('electron', () => ({
  app: { getPath: () => root, getVersion: () => '0.0.0', getName: () => 'test', isPackaged: false, on: () => undefined },
  BrowserWindow: { getAllWindows: () => [], getFocusedWindow: () => null, fromWebContents: () => null }
}));
vi.mock('../../electron/deviceAnchorStore.js', () => ({
  loadDesktopLibraryWriterBinding: (libraryPath: string) => ({ deviceAnchor: 'dive-actions', libraryPath })
}));
vi.mock('../../electron/ipc/paths.js', () => ({ resolveAppPaths: () => testAppPaths(root) }));
vi.mock('../shared/platform/runtimeInvoke', () => ({ getRuntimeInvoke: () => async (command: string, args: Record<string, unknown>) => {
  const { handleStorageCommand } = await import('../../electron/ipc/storageCommands');
  // The app queues requests for the database the same way.
  return (await import('../../electron/database/connection')).runWithDatabaseConnectionOwner(() => handleStorageCommand(command, args ?? {}));
} }));

import { initializeDatabase } from '../../electron/database/migrate';
import { nodeReadingSummary, nodeReviewSummary } from '../../lib/core/nodes/nodeLearningSummary';
import { closeLibrary, listRefreshes, nextDay, now, openDiveInWorkspace, state, testAppPaths } from '../test/workspaceDiveActions.testSupport';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-dive-actions-'));
  initializeDatabase();
});
afterEach(async () => {
  vi.useRealTimers();
  await closeLibrary();
  await fs.rm(root, { recursive: true, force: true });
});

const current = () => state().reviewSession.currentNodeId;
const shows = (id: string | null) => vi.waitFor(() => {
  expect(state().appActionHistory.pendingAction ?? state().appActionHistory.applying).toBeNull();
  expect(current()).toBe(id);
});
const topicActions = {
  read: (at: string) => state().readReviewTopic(at),
  later: (at: string) => state().postponeReviewTopic(at),
  soon: (at: string) => state().revisitReviewTopicSoon(at),
  dismiss: (at: string) => state().dismissReviewTopic(at),
  'postpone by week': (at: string) => state().setReviewTopicDelay(current()!, 2, at),
  'postpone by day': (at: string) => state().setReviewTopicDelay(current()!, 3, at, undefined, 'days')
};
const topicCases = Object.entries(topicActions);

it.each(topicCases.flatMap(([name, act]) => (['initial', 'topics'] as const).map(phase => ({ name, act, phase }))))(
  'saves $name in the $phase part of a Dive, then undoes and redoes it', async ({ act, phase }) => {
    await openDiveInWorkspace('topic', phase);
    const first = current();
    expect(state().reviewSession.dive).toMatchObject({ phase, stop: null });
    expect(await act(now)).toBe(true);
    const second = current();
    expect(second).not.toBe(first);
    expect(state().undoApplicationOperation!()).toBe(true);
    await shows(first);
    expect(state().redoApplicationOperation!()).toBe(true);
    await shows(second);
    expect(state().reviewSession.dive?.phase).toBe(phase);
  });

it.each(topicCases)('saves %s in a Dive left open since the day before', async (_name, act) => {
  await openDiveInWorkspace('topic');
  const first = current();
  const day = state().reviewSession.daily!.dayKey;
  vi.setSystemTime(new Date(nextDay));
  expect(await act(nextDay)).toBe(true);
  expect(state().reviewSession.daily!.dayKey).not.toBe(day);
  expect(state().reviewSession.dive).toBeTruthy();
  expect(current()).not.toBe(first);
});

it('saves a grade in a Dive left open since the day before', async () => {
  await openDiveInWorkspace('item');
  const first = current()!;
  state().revealReviewAnswer();
  vi.setSystemTime(new Date(nextDay));
  expect(await state().gradeReviewCard(3, nextDay)).toBe(true);
  expect(nodeReviewSummary(state().nodesById[first])).toBeTruthy();
  expect(state().reviewSession.dive).toBeTruthy();
  expect(current()).not.toBe(first);
});

const menuRemovals = [
  ['Dive', 'dismissed', () => state().dismissNode(current()!, now)],
  ['Dive', 'shelved', () => state().shelveNode(current()!, now)],
  ['Flow', 'dismissed', () => state().dismissNode(current()!, now)],
  ['Flow', 'shelved', () => state().shelveNode(current()!, now)]
] as const;

it.each(menuRemovals.flatMap(([place, name, act]) => (['panel', 'sync'] as const).map(source => [place, name, source, act] as const)))(
  'leaves the current %s Topic once it is %s from a menu, returns on undo, and reads it after a %s refresh', async (place, _name, source, act) => {
  const refreshList = listRefreshes[source];
  await openDiveInWorkspace('topic');
  if (place === 'Flow') await state().startReviewSession(now, { returnFromDive: true });
  const first = current()!;
  expect(act()).toBe(true);
  await vi.waitFor(() => expect(current()).not.toBe(first));
  const next = current();
  await refreshList();
  expect(state().reviewSession.dive?.phase).toBe(place === 'Dive' ? 'initial' : undefined);
  expect(state().undoApplicationOperation!()).toBe(true);
  await shows(first);
  expect(nodeReadingSummary(state().nodesById[first])?.state).not.toBe('dismissed');
  expect(state().nodesById[first]!.shelvedAt).toBeNull();
  // Flow reopens its list in the background once the change is undone.
  await new Promise(resolve => setTimeout(resolve, 200));
  expect(current()).toBe(first);
  expect(state().redoApplicationOperation!()).toBe(true);
  await shows(next);
  await new Promise(resolve => setTimeout(resolve, 200));
  await refreshList();
  expect(state().undoApplicationOperation!()).toBe(true);
  await shows(first);
  await new Promise(resolve => setTimeout(resolve, 200));
  await refreshList();
  await state().readReviewTopic(now);
  await vi.waitFor(() => expect(current()).not.toBe(first));
  expect(state().reviewSession.readTopicCount).toBe(1);
});

it('reads the current Dive Topic after the daily list was rebuilt around it', async () => {
  await openDiveInWorkspace('topic');
  const first = current()!;
  const other = ['one', 'two', 'three'].find(id => id !== first)!;
  expect(state().dismissNode(other, now)).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 200));
  await listRefreshes.panel();
  await state().readReviewTopic(now);
  await vi.waitFor(() => expect(current()).not.toBe(first));
  expect(state().reviewSession.readTopicCount).toBe(1);
});

it('postpones another Topic in a Dive after the daily list was rebuilt around it', async () => {
  await openDiveInWorkspace('topic');
  const first = current()!;
  const [dismissed, postponed] = ['one', 'two', 'three'].filter(id => id !== first) as [string, string];
  expect(state().dismissNode(dismissed, now)).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 200));
  await listRefreshes.panel();
  expect(await state().setReviewTopicDelay(postponed, 2, now)).toBe(true);
  expect(current()).toBe(first);
});
