import { describe, expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../../../../lib/core/database/workspaceSnapshot';
import { DIVE_NODE_FILTER } from '../../../../../lib/core/nodes/dive';
import { createManualVirtualNodeFilter } from '../../../../../lib/core/nodes/virtualNodeFilter';
import { buildNodeLink } from '../../../../../lib/platform/nodeLink';

import { canOpenMobileNodeLink, createMobileNodeLinkNavigation } from './mobileNodeLink';

function snapshot(): WorkspaceSnapshot {
  const record = (id: string, kind: 'topic' | 'folder') => ({ id, kind, title: id,
    content: kind === 'topic' ? 'Readable body' : '', parentNodeId: null, anchorLink: null,
    createdAt: '2026-09-20', updatedAt: '2026-09-20', hideTitleHeading: false,
    isTitleManual: false, reading: null, reveal: null, review: null });
  return { activeNodeId: 'topic-A', nodeOrder: ['topic-A', 'folder-A'],
    nodesById: { 'topic-A': record('topic-A', 'topic'), 'folder-A': record('folder-A', 'folder') },
    trashedNodeIds: [], untitledSequenceByParent: {} };
}
const link = (nodeId = 'topic-A') => buildNodeLink(nodeId);

function harness(ready = true) {
  const context = { ready, snapshot: snapshot() as WorkspaceSnapshot | null };
  const open = vi.fn();
  const report = vi.fn();
  const session = createMobileNodeLinkNavigation({ getContext: () => context, open, report });
  return { context, open, report, session };
}

describe('mobile external navigation', () => {
  it('waits for readiness and selects the latest valid request', () => {
    const h = harness(false);
    h.session.receive(link());
    h.session.receive(link('folder-A'));
    expect(h.open).not.toHaveBeenCalled();
    h.context.ready = true;
    h.session.flush();
    h.session.flush();
    expect(h.open).toHaveBeenCalledExactlyOnceWith('folder-A');
  });
  it('allows subsequent intentional opens with no time threshold', () => {
    const h = harness();
    h.session.receive(link());
    h.session.receive(link());
    expect(h.open.mock.calls).toEqual([['topic-A'], ['topic-A']]);
  });
  it.each(['missing', 'invalid_link'])('keeps selection on %s', (failure) => {
    const h = harness();
    if (failure === 'missing') h.context.snapshot = null;
    h.session.receive(failure === 'invalid_link' ? 'file:///tmp/data' : link());
    expect(h.report).toHaveBeenCalledExactlyOnceWith(failure);
    expect(h.open).not.toHaveBeenCalled();
  });
  it('checks the target against the library as it is once ready', () => {
    const h = harness(false);
    h.session.receive(link());
    h.context.snapshot!.nodesById['topic-A']!.deletedAt = '2026-09-20';
    h.context.ready = true;
    h.session.flush();
    expect(h.report).toHaveBeenCalledExactlyOnceWith('missing');
    expect(h.open).not.toHaveBeenCalled();
  });
  it('does not navigate after disposal', () => {
    const h = harness(false);
    h.session.receive(link());
    h.session.stop();
    h.context.ready = true;
    h.session.flush();
    h.session.receive(link());
    expect(h.open).not.toHaveBeenCalled();
    expect(h.report).not.toHaveBeenCalled();
  });
});

describe('mobile link visibility and cancellation', () => {
  it('rejects a deleted metadata-only topic', () => {
    const state = snapshot();
    state.nodesById['topic-A']!.content = '';
    state.nodesById['topic-A']!.hasContent = true;
    state.nodesById['topic-A']!.deletedAt = '2026-09-20';
    expect(canOpenMobileNodeLink(state, 'topic-A')).toBe(false);
  });
  it('rejects a metadata-only topic below a deleted ancestor', () => {
    const state = snapshot();
    state.nodesById['topic-A']!.content = '';
    state.nodesById['topic-A']!.hasContent = true;
    state.nodesById['topic-A']!.parentNodeId = 'folder-A';
    state.nodesById['folder-A']!.deletedAt = '2026-09-20';
    expect(canOpenMobileNodeLink(state, 'topic-A')).toBe(false);
    expect(canOpenMobileNodeLink(state, 'folder-A')).toBe(false);
    expect(canOpenMobileNodeLink(state, 'absent')).toBe(false);
  });
  it('opens a known topic with missing body using existing reading semantics', () => {
    const state = snapshot();
    state.nodesById['topic-A']!.content = '';
    state.nodesById['topic-A']!.bodyStatus = 'missing';
    expect(canOpenMobileNodeLink(state, 'topic-A')).toBe(true);
  });
  it('opens a metadata-only topic whose body is loaded on demand', () => {
    const state = snapshot();
    state.nodesById['topic-A']!.content = '';
    state.nodesById['topic-A']!.bodyStatus = 'ready';
    state.nodesById['topic-A']!.hasContent = true;
    expect(canOpenMobileNodeLink(state, 'topic-A')).toBe(true);
  });
  it('opens excerpts, cards, folders, indexes and Dives', () => {
    const state = snapshot();
    const add = (id: string, change: object) => {
      state.nodesById[id] = { ...state.nodesById['topic-A']!, id, ...change };
      state.nodeOrder.push(id);
    };
    add('excerpt', { parentNodeId: 'topic-A', anchorLink: { startOffset: 0, endOffset: 4, selectedText: 'Read' } });
    add('card', { kind: 'item', reveal: 'Answer' });
    add('index', { kind: 'folder', content: '', parentNodeId: 'special-virtual-root', virtualFilter: createManualVirtualNodeFilter() });
    add('dive', { kind: 'folder', content: '', virtualFilter: DIVE_NODE_FILTER });
    for (const id of ['topic-A', 'excerpt', 'card', 'folder-A', 'index', 'dive']) {
      expect(canOpenMobileNodeLink(state, id), id).toBe(true);
    }
  });
});
