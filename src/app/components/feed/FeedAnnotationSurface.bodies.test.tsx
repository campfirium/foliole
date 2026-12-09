import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { createInitialWorkspaceState, useWorkspaceStore } from '../../../store/workspaceStore';

import { FeedAnnotationSurface } from './FeedAnnotationSurface';

const { ensureWorkspaceNodeDocumentReady } = vi.hoisted(() => ({ ensureWorkspaceNodeDocumentReady: vi.fn(async () => null) }));

vi.mock('../../../store/workspaceNodePreparation', () => ({ ensureWorkspaceNodeDocumentReady }));
vi.mock('../../../shared/platform/workspaceRuntimeRepository', () => ({ hasWorkspaceRuntimeRepository: () => true }));

const STAMP = '2026-12-08T00:00:00.000Z';

function node(id: string, parentNodeId: string | null, anchorKind: 'highlight' | null, content: string) {
  return {
    anchorLink: anchorKind ? { kind: anchorKind, locator: { from: 0, originalText: 'x', to: 1 } } : null,
    content, createdAt: STAMP, id, kind: 'topic', parentNodeId, reveal: null, review: null, title: id, updatedAt: STAMP
  };
}

const ITEM = { id: 'item-1', libraryState: 'saved', readwiseNodeId: null, title: 'Probe', topicNodeId: 'topic-1', updatedAt: '2026-12-08T00:00:00.000Z' } as never;

beforeEach(() => {
  ensureWorkspaceNodeDocumentReady.mockClear();
  useWorkspaceStore.setState({
    ...createInitialWorkspaceState(new Date(STAMP)),
    nodesById: {
      'topic-1': node('topic-1', null, null, 'Body'),
      'highlight-1': node('highlight-1', 'topic-1', 'highlight', ''),
      'other-child': node('other-child', 'topic-1', null, ''),
      'unrelated': node('unrelated', 'topic-9', 'highlight', '')
    } as never
  });
});

it("loads the bodies of the post's highlights so an opened toolbar shows the saved note", () => {
  const editorRef = { current: { onScroll: () => () => undefined } as unknown as EditorAdapter };
  render(
    <AppearanceSettingsProvider>
      <FeedAnnotationSurface editorRef={editorRef} item={ITEM} nodeId="topic-1" onOpenNode={vi.fn()} readerBodyStart={0} />
    </AppearanceSettingsProvider>
  );
  expect(ensureWorkspaceNodeDocumentReady).toHaveBeenCalledTimes(1);
  expect(ensureWorkspaceNodeDocumentReady).toHaveBeenCalledWith('highlight-1', { keepWarm: true });
});
