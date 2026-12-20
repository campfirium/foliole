import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { loadWorkspaceNodeDocumentFromRuntime } from '../../../shared/platform/workspaceRuntimeRepository';
import { isNodeDocumentLoaded } from '../../../store/workspaceRendererBoundary';
import { createInitialWorkspaceState, useWorkspaceStore } from '../../../store/workspaceStore';

import { FeedAnnotationSurface } from './FeedAnnotationSurface';

const { prepareCalls } = vi.hoisted(() => ({ prepareCalls: { count: 0 } }));
vi.mock('../../../store/workspaceNodePreparation', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../store/workspaceNodePreparation')>();
  return {
    ...original,
    ensureWorkspaceNodeDocumentReady: (...args: Parameters<typeof original.ensureWorkspaceNodeDocumentReady>) =>
      ++prepareCalls.count > 30 ? Promise.resolve(null) : original.ensureWorkspaceNodeDocumentReady(...args)
  };
});
vi.mock('../../../shared/platform/workspaceRuntimeRepository', () => ({
  hasWorkspaceRuntimeRepository: () => true,
  loadWorkspaceNodeDocumentFromRuntime: vi.fn()
}));

const STAMP = '2026-12-08T00:00:00.000Z';
const ids = ['h1', 'h2', 'h3', 'h4'];

function node(id: string, parentNodeId: string | null, highlight: boolean) {
  return {
    anchorLink: highlight ? { kind: 'highlight', locator: { from: 0, originalText: 'x', to: 1 } } : null,
    bodyStatus: 'missing', content: '', createdAt: STAMP, hasContent: true, id, kind: 'topic', parentNodeId,
    reveal: null, review: null, title: id, updatedAt: STAMP
  };
}

const ITEM = { id: 'item-1', libraryState: 'saved', readwiseNodeId: null, title: 'Probe', topicNodeId: 'topic-1', updatedAt: STAMP } as never;

beforeEach(() => {
  vi.mocked(loadWorkspaceNodeDocumentFromRuntime).mockReset();
  vi.mocked(loadWorkspaceNodeDocumentFromRuntime).mockImplementation(async (nodeId: string) =>
    vi.mocked(loadWorkspaceNodeDocumentFromRuntime).mock.calls.length > 40 ? null : ({ content: `x\n※ note ${nodeId}`, hideTitleHeading: false, nodeId, reveal: null }) as never);
  useWorkspaceStore.setState({
    ...createInitialWorkspaceState(new Date(STAMP)),
    activeNodeId: 'topic-1',
    nodeOrder: ['topic-1', ...ids],
    nodesById: { 'topic-1': { ...node('topic-1', null, false), content: 'Body', bodyStatus: 'ready' }, ...Object.fromEntries(ids.map((id) => [id, node(id, 'topic-1', true)])) } as never
  });
});

it('does not keep reloading highlight bodies when a post has more than two', async () => {
  const editorRef = { current: { onScroll: () => () => undefined } as unknown as EditorAdapter };
  render(
    <AppearanceSettingsProvider>
      <FeedAnnotationSurface editorRef={editorRef} item={ITEM} nodeId="topic-1" onOpenNode={vi.fn()} readerBodyStart={0} />
    </AppearanceSettingsProvider>
  );
  await new Promise((resolve) => setTimeout(resolve, 300));
  const loaded = ids.filter((id) => isNodeDocumentLoaded(useWorkspaceStore.getState().nodesById[id]!));
  expect(loaded.length).toBeLessThanOrEqual(2);
  expect(prepareCalls.count).toBeLessThan(12);
});
