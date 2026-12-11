import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';

import { FeedTopicReader, type CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';

const captured = vi.hoisted(() => ({ props: null as Record<string, unknown> | null, clozeNodeId: null as string | null }));
const handlers = vi.hoisted(() => ({
  editHistory: { documentId: 'topic-1' },
  onAddExistingHighlightNote: vi.fn(),
  onAdjustExistingHighlightRange: vi.fn(),
  onCreateSelectionAnnotation: vi.fn(),
  onDeleteExistingHighlight: vi.fn(),
  onRestoreFromTrash: vi.fn(),
  onSaveArticleContent: vi.fn()
}));
vi.mock('./companionNodeMutationProps', () => ({ resolveNodeMutationProps: () => handlers }));
vi.mock('./CompanionFormulaClozeLayer', () => ({
  CompanionReadingClozeLayers: (props: { children: ReactNode; nodeId: string }) => {
    captured.clozeNodeId = props.nodeId;
    return <>{props.children}</>;
  }
}));
vi.mock('./CompanionReadableArticleSurface', () => ({
  ImmersiveReadableArticle: (props: Record<string, unknown> & { footer: ReactNode }) => {
    captured.props = props;
    return <article>{props.footer}</article>;
  }
}));

const workspaceSync = { state: { workspace_snapshot: { libraryScope: 'lib', nodesById: {} } } } as unknown as CompanionFeedWorkspaceSync;
const article = { content: 'Body', currentVersionId: 'v1', hideTitleHeading: false, nodeId: 'topic-1',
  persistedNodeViewState: null, pdfAttachmentId: null, textAnchorDecorations: [], title: 'Rivers' };

it('reads the saved post as its library Topic with annotation handlers but without body editing', () => {
  render(<FeedTopicReader article={article} footer={<p>actions</p>} onExit={vi.fn()} workspaceSync={workspaceSync}
    pageChrome={{ leading: null, render: () => null }} />);
  expect(screen.getByText('actions')).toBeInTheDocument();
  expect(captured.clozeNodeId).toBe('topic-1');
  const props = captured.props!;
  expect((props.readableArticle as { nodeId: string }).nodeId).toBe('topic-1');
  expect(props.onCreateSelectionAnnotation).toBe(handlers.onCreateSelectionAnnotation);
  expect(props.onAddExistingHighlightNote).toBe(handlers.onAddExistingHighlightNote);
  expect(props.onAdjustExistingHighlightRange).toBe(handlers.onAdjustExistingHighlightRange);
  expect(props.onDeleteExistingHighlight).toBe(handlers.onDeleteExistingHighlight);
  expect(props.snapshot).toBe(workspaceSync.state.workspace_snapshot);
  expect(typeof props.onScrollTopChange).toBe('function');
  // The page's own header carries the title.
  expect((props.readableArticle as { hideTitleHeading: boolean }).hideTitleHeading).toBe(true);
  expect(props).not.toHaveProperty('onSaveArticleContent');
  expect(props).not.toHaveProperty('onRestoreFromTrash');
  expect(props).not.toHaveProperty('editHistory');
});
