// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { DIVE_NODE_FILTER } from '../../lib/core/nodes/dive';
import { getDiveRepository, installBrowserDiveRepository } from '../shared/platform/desktop/diveRepository';
import { getDiveTargets, installBrowserDiveTargets } from '../shared/platform/desktop/diveTargetStore';
import { emptyBrowserDailyFlow } from '../shared/platform/runtime/browserDailyFlowState';
import { installBrowserDailyFlowRuntime } from '../shared/platform/runtime/dailyFlowBrowserRuntime';
import { loadDailyFlowViewRuntime } from '../shared/platform/runtime/dailyFlowRuntimeRepository';
import { installDemoRuntimeController, type DemoRuntimeController } from '../shared/platform/runtime/demoRuntime';

import { installBrowserWorkspace } from './installBrowserWorkspace';
import { installWorkspaceBrowserCommit } from './workspaceBrowserCommit';
import { createEmptyReviewSession } from './workspaceReviewReading';
import { createInitialWorkspaceState, useWorkspaceStore as store } from './workspaceStore';

const now = '2026-10-28T08:00:00.000Z';
const scope = { id: 'dive', topicIds: ['source', 'child'] };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  installWorkspaceBrowserCommit(null);
  installBrowserDailyFlowRuntime(null);
  localStorage.clear();
  const node = (id: string, parentNodeId: string | null, extra = {}) => ({ id, kind: 'topic', parentNodeId, title: id,
    content: `Body ${id}`, reveal: null, review: null, createdAt: now, updatedAt: now, ...extra });
  const nodes = [node('outside', null), node('source', null), node('child', 'source'),
    node('dive', null, { kind: 'folder', content: '', virtualFilter: DIVE_NODE_FILTER, manualChildOrder: ['source'] })];
  store.setState({ ...createInitialWorkspaceState(new Date(now)), browserDailyFlow: emptyBrowserDailyFlow(),
    libraryScope: 'browser-workspace', nodeOrder: nodes.map(entry => entry.id),
    nodesById: Object.fromEntries(nodes.map(entry => [entry.id, entry])) as never, reviewSession: createEmptyReviewSession() });
  installBrowserWorkspace(store, localStorage, store.getState());
});
const clock = (getNowIso: DemoRuntimeController['getNowIso']): DemoRuntimeController => ({
  clearLocalData: async () => false, continueToNextPreviewDay: () => undefined, getNowIso,
  getState: () => ({ clearError: null, manualAdvanceDays: 0, importError: null, importedTopicCount: 0, isDemo: false,
    previewDay: 0, startedAt: null }),
  importMarkdown: async () => ({ ignoredCount: 0, importedTopicCount: 0 }), subscribe: () => () => undefined
});
afterEach(() => {
  vi.useRealTimers();
  installDemoRuntimeController(clock(realNow => realNow.toISOString()));
  installWorkspaceBrowserCommit(null);
  installBrowserDailyFlowRuntime(null);
  installBrowserDiveRepository(null);
  installBrowserDiveTargets(null);
});

it('stays inside the Dive when the current topic is dismissed', async () => {
  await store.getState().startReviewSession(now);
  await store.getState().startReviewSession(now, { dive: scope });
  const first = store.getState().reviewSession.currentNodeId!;
  expect(await store.getState().dismissReviewTopic(now)).toBe(true);
  await vi.waitFor(() => expect(store.getState().reviewSession.currentNodeId).not.toBe(first));
  expect(store.getState().reviewSession.dive?.id).toBe('dive');
  expect(scope.topicIds).toContain(store.getState().reviewSession.currentNodeId);
});

it('reads only the Dive to its checkpoint, then returns to the daily Flow', async () => {
  await store.getState().startReviewSession(now);
  expect(await store.getState().startReviewSession(now, { dive: scope })).toBe(true);
  const read: string[] = [];
  while (store.getState().reviewSession.currentNodeId) {
    read.push(store.getState().reviewSession.currentNodeId!);
    expect(await store.getState().readReviewTopic(now)).toBe(true);
  }
  expect(read.sort()).toEqual(['child', 'source']);
  expect(store.getState().reviewSession.dive?.stop).toBe('finished');
  const session = store.getState().reviewSession;
  const view = await loadDailyFlowViewRuntime({ now, mode: 'recommended', includeEntries: true,
    dive: { id: 'dive', mode: session.dive!.mode, phase: session.dive!.phase, position: session.dive!.position,
      limit: session.dive!.limit, currentNodeId: null, revisitIds: [], stopped: true } }, session, store.getState().nodesById);
  expect(view.view.status).toBe('ready');
  installBrowserWorkspace(store, localStorage);
  expect(store.getState().reviewSession.dive?.stop).toBe('finished');
  expect(await store.getState().startReviewSession(now, { returnFromDive: true })).toBe(true);
  expect(store.getState().reviewSession.currentNodeId).toBe('outside');
});

const exam = { targetDate: '2026-11-11', leadDays: 14 };

async function readToCheckpoint(at: string) {
  await store.getState().startReviewSession(at);
  await store.getState().startReviewSession(at, { dive: scope });
  while (store.getState().reviewSession.currentNodeId) await store.getState().readReviewTopic(at);
}

it('keeps a Dive target date across a reload until it is cleared', async () => {
  expect(await getDiveRepository()!.loadTarget!('dive')).toBeNull();
  await getDiveRepository()!.saveTarget!('dive', exam);
  installBrowserWorkspace(store, localStorage);
  expect(await getDiveRepository()!.loadTarget!('dive')).toEqual(exam);
  expect(getDiveTargets().get('dive')).toEqual(exam);
  await getDiveRepository()!.saveTarget!('dive', null);
  installBrowserWorkspace(store, localStorage);
  expect(await getDiveRepository()!.loadTarget!('dive')).toBeNull();
  expect(getDiveTargets().size).toBe(0);
});

it('refuses a date for something that is not a Dive or is not a calendar date', async () => {
  await expect(getDiveRepository()!.saveTarget!('source', exam)).rejects.toThrow('Dive not found');
  await expect(getDiveRepository()!.saveTarget!('dive', { ...exam, targetDate: '2026-02-30' })).rejects.toThrow();
  expect(store.getState().diveTargets).toEqual({});
});

it('reports a passed target date at the checkpoint', async () => {
  await getDiveRepository()!.saveTarget!('dive', exam);
  await readToCheckpoint('2026-11-12T08:00:00.000Z');
  expect(await store.getState().startReviewSession('2026-11-12T08:00:00.000Z', { dive: scope, diveStep: 'continue' })).toBe(true);
  expect(store.getState().reviewSession.dive).toMatchObject({ phase: 'today', targetExpired: true });
});

// The web demo runs on its own preview day, so a resume without a time must stay on that day.
it('stays on the checkpoint when the date is cleared on a later preview day', async () => {
  const later = '2026-11-12T08:00:00.000Z';
  installDemoRuntimeController(clock(() => later));
  await getDiveRepository()!.saveTarget!('dive', exam);
  await readToCheckpoint(later);
  await store.getState().startReviewSession(later, { dive: scope, diveStep: 'continue' });
  await getDiveRepository()!.saveTarget!('dive', null);
  await store.getState().resumeReviewSession();
  expect(store.getState().reviewSession.dive?.phase).toBe('today');
  expect(store.getState().reviewSession.dive?.targetExpired).toBeUndefined();
});

// Two views read together right after a reset, and each may have to prepare the day first.
it('serves views that prepare the same day at once', async () => {
  const session = store.getState().reviewSession;
  const read = () => loadDailyFlowViewRuntime({ now, mode: 'recommended', includeEntries: true }, session, store.getState().nodesById);
  const views = await Promise.all([read(), read()]);
  expect(views.map(entry => entry.view.status)).toEqual(['ready', 'ready']);
});

// Visitors make their own cards by cloze, so these go through the same creation action the editor uses.
async function cloze(id: string, at = now) {
  vi.setSystemTime(new Date(at));
  return (await store.getState().createQANodeFromSelection('child', `Prompt ${id}`, `Answer ${id}`, id))!;
}
const deepStep = (at = now) => store.getState().startReviewSession(at, { dive: scope, diveStep: 'deep' });
// The first checkpoint closes the opening round; deep dive is offered once the day's rounds are clear.
async function clearRegularRounds() {
  await readToCheckpoint(now);
  await store.getState().startReviewSession(now, { dive: scope, diveStep: 'continue' });
}

it('reviews cards made before the date is set early, and keeps the grade across a reload', async () => {
  const card = await cloze('early');
  const due = store.getState().nodesById[card]!.review!.due;
  expect(Date.parse(due)).toBeGreaterThan(Date.parse(now));
  await getDiveRepository()!.saveTarget!('dive', exam);
  await clearRegularRounds();
  expect(store.getState().reviewSession.dive).toMatchObject({ deepAvailable: true });
  expect(await deepStep()).toBe(true);
  expect(store.getState().reviewSession).toMatchObject({ currentNodeId: card, dive: { phase: 'deep' } });
  store.getState().revealReviewAnswer();
  expect(await store.getState().gradeReviewCard(3, now)).toBe(true);
  expect(store.getState().reviewSession.dive).toMatchObject({ phase: 'deep', stop: 'finished' });
  installBrowserWorkspace(store, localStorage);
  expect(store.getState().nodesById[card]!.review).toMatchObject({ reps: 1, lastReviewAt: now });
});

it('serves a card made after the date is set in the regular rounds the same day', async () => {
  await getDiveRepository()!.saveTarget!('dive', exam);
  await store.getState().startReviewSession(now);
  await store.getState().startReviewSession(now, { dive: scope });
  const card = await cloze('capped');
  expect(Date.parse(store.getState().nodesById[card]!.review!.due)).toBeLessThanOrEqual(Date.parse(now));
  const served: string[] = [];
  for (let step = 0; step < 8; step += 1) {
    const session = store.getState().reviewSession;
    if (session.dive?.stop === 'finished' && !served.includes(card)) {
      await store.getState().startReviewSession(now, { dive: scope, diveStep: 'continue' });
    }
    const id = store.getState().reviewSession.currentNodeId;
    if (!id) continue;
    served.push(id);
    if (id !== card) await store.getState().readReviewTopic(now);
    else { store.getState().revealReviewAnswer(); await store.getState().gradeReviewCard(3, now); }
  }
  expect(served).toContain(card);
  expect(store.getState().nodesById[card]!.review!.reps).toBe(1);
});

it('ends deep dive at once when the Dive has no cards', async () => {
  await getDiveRepository()!.saveTarget!('dive', exam);
  await clearRegularRounds();
  expect(await deepStep()).toBe(true);
  expect(store.getState().reviewSession).toMatchObject({ currentNodeId: null, dive: { phase: 'deep', stop: 'empty' } });
});
