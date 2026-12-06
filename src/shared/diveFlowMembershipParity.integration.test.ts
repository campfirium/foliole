// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import { addNode, now, setup } from '../../electron/database/diveDailyFlow.testSupport';
import { deepLibrary, deepSettings } from '../../electron/database/diveDeepFlow.testSupport';
import { closeLibraries } from '../../electron/database/syncLibrary.testSupport';
import { loadDailyFlowLearningSnapshot } from '../../lib/core/flow/dailyFlowLearningSnapshot';
import { createSqliteDailyFlowStore } from '../../lib/core/flow/dailyFlowSqliteStore';
import { readDeepDiveBatch } from '../../lib/core/flow/deepDiveFlow';
import { readDiveFlowMembers } from '../../lib/core/flow/diveFlowMembership';
import { DIVE_NODE_FILTER } from '../../lib/core/nodes/dive';
import type { DbPort } from '../../lib/core/sync/dbPort';

import { resolveDiveFlowMemberIds } from './diveMembership';
import { createBrowserDailyFlowStore, type BrowserFlowWorkspace } from './platform/runtime/browserDailyFlowStore';

afterEach(closeLibraries);

type Spec = { id: string; kind: 'folder' | 'topic' | 'item'; parent: string | null; deleted?: boolean; virtual?: boolean };

it('counts the same Dive members from a browser workspace as from the stored library', async () => {
  const { peer, scope } = await setup('topic');
  const specs: Spec[] = [
    { id: 'folder', kind: 'folder', parent: null }, { id: 'sub', kind: 'folder', parent: 'folder' },
    { id: 'deep', kind: 'topic', parent: 'sub' }, { id: 'nested', kind: 'topic', parent: 'deep' },
    { id: 'card', kind: 'item', parent: 'nested' }, { id: 'loose', kind: 'item', parent: 'folder' },
    { id: 'gone', kind: 'topic', parent: 'folder', deleted: true }, { id: 'goneCard', kind: 'item', parent: 'gone', deleted: true },
    { id: 'index', kind: 'folder', parent: 'folder', virtual: true }, { id: 'indexed', kind: 'topic', parent: 'index' },
    { id: 'binned', kind: 'folder', parent: null, deleted: true }, { id: 'hidden', kind: 'topic', parent: 'binned' }
  ];
  for (const spec of specs) {
    addNode(peer, spec.id, 0, 'topic', spec.parent);
    peer.db.prepare('UPDATE nodes SET kind = ?, deleted_at = ?, virtual_filter = ? WHERE id = ?').run(spec.kind,
      spec.deleted ? '2026-10-01T00:00:00.000Z' : null, spec.virtual ? JSON.stringify(DIVE_NODE_FILTER) : null, spec.id);
  }
  const sources = ['folder', 'a', 'hidden'];
  const nodesById = Object.fromEntries([...specs, { id: 'a', kind: 'topic' as const, parent: null }].map((spec: Spec) => [spec.id,
    { id: spec.id, kind: spec.kind, parentNodeId: spec.parent, title: spec.id,
      virtualFilter: spec.virtual ? DIVE_NODE_FILTER : null }]));
  const snapshot = { nodesById, nodeOrder: Object.keys(nodesById),
    trashedNodeIds: specs.filter(spec => spec.deleted).map(spec => spec.id) };
  const { id } = scope(sources);

  const stored = await readDiveFlowMembers(peer.port, id);
  expect(stored).toEqual(['a', 'card', 'deep', 'nested']);
  expect(resolveDiveFlowMemberIds(snapshot, { id, title: 'Test Dive', directSourceIds: sources })).toEqual(stored);
});

it('takes the same deep dive batch from a browser workspace as from the stored library', async () => {
  const library = await deepLibrary();
  const stored = createSqliteDailyFlowStore(library.peer.port, {
    learningSnapshot: (db: DbPort, ids?: readonly string[]) => loadDailyFlowLearningSnapshot(db, 'desktop', ids)
  } as unknown as Parameters<typeof createSqliteDailyFlowStore>[1]);
  const all = await library.facts();
  const workspace = { ...all, diveTargets: {} } as unknown as BrowserFlowWorkspace;
  const browser = createBrowserDailyFlowStore(() => workspace, () => undefined);
  const members = await readDiveFlowMembers(library.peer.port, library.dive.id);
  const settings = deepSettings(library.peer.file);
  const range = { from: '2026-10-29T00:00:00.000Z', reviewedBefore: now };

  expect(await browser.readDeepDiveDue!(members, range)).toEqual(
    (await stored.readDeepDiveDue!(members, range)).map(row => ({ ...row })));
  const batch = await readDeepDiveBatch(stored, members, now, settings);
  expect(batch.length).toBeGreaterThan(0);
  expect(await readDeepDiveBatch(browser, members, now, settings)).toEqual(batch);
});
