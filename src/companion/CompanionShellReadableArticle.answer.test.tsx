import { screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { getImageClozeEditorPresentation } from '../features/image-cloze/model/imageClozePresentation';
import { renderWithLocalization } from '../shared/localization/testLocalization';
import { resolveLoadedCompanionArticle } from '../shared/platform/companionReadableArticle';

import { createBreadcrumbSnapshot, createItemReviewSurface } from './CompanionShellBreadcrumbTestSupport';
import { CompanionShellReadableArticle } from './CompanionShellReadableArticle';

const hash = 'a'.repeat(64);
vi.mock('@/features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: (props: { value: string }) => <article>{props.value}</article>
}));

type Props = ComponentProps<typeof CompanionShellReadableArticle>;

function createProps(flow: boolean, browsing = false): Props {
  const snapshot = createBreadcrumbSnapshot();
  const node = snapshot.nodesById['item-1']!;
  const article = resolveLoadedCompanionArticle(snapshot, {
    id: node.id, content: node.content, reveal: node.reveal, title: node.title,
    body_blob_hash: null, content_status: 'ready', pdf_attachment_id: null
  });
  node.content = '';
  node.reveal = null;
  const base = createItemReviewSurface();
  const surface = {
    ...base,
    isFlowBrowsing: browsing,
    selectedBrowseNodeId: browsing ? node.id : null,
    readableArticle: article,
    effectiveReviewSession: {
      ...base.effectiveReviewSession,
      currentCard: { ...base.effectiveReviewSession.currentCard, nodeId: node.id,
        content: node.content, reveal: 'Review answer', hasAnswer: true, itemKind: 'fsrs' }
    }
  } as unknown as Props['surface'];
  return {
    flow,
    onExit: vi.fn(),
    surface,
    workspaceSync: {
      state: { workspace_snapshot: snapshot, remembered_targets: [] },
      refreshAfterMutation: vi.fn()
    } as unknown as Props['workspaceSync']
  };
}

describe('Companion Item answer visibility', () => {
  it.each([false, true])('shows the selected Item answer while reading with Flow browsing=%s', browsing => {
    const props = createProps(false, browsing);
    renderWithLocalization(<CompanionShellReadableArticle {...props} />);

    expect(screen.getByText('Prompt body')).toBeInTheDocument();
    expect(screen.getByText('Answer')).toBeInTheDocument();
    expect(screen.queryByText('Review answer')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Show Answer')).not.toBeInTheDocument();
  });

  it('reveals only on request in review and immediately shows the answer after leaving review', () => {
    const props = createProps(true);
    const view = renderWithLocalization(<CompanionShellReadableArticle {...props} />);
    expect(screen.getByText('Prompt body')).toBeInTheDocument();
    expect(screen.queryByText('Review answer')).not.toBeInTheDocument();
    expect(screen.queryByText('Answer')).not.toBeInTheDocument();

    props.surface.isAnswerRevealed = true;
    view.rerender(<CompanionShellReadableArticle {...props} />);
    expect(screen.getByText('Review answer')).toBeInTheDocument();

    props.surface.isAnswerRevealed = false;
    view.rerender(<CompanionShellReadableArticle {...props} flow={false} />);
    expect(screen.getByText('Answer')).toBeInTheDocument();
    expect(screen.queryByText('Review answer')).not.toBeInTheDocument();

    view.rerender(<CompanionShellReadableArticle {...props} />);
    expect(screen.queryByText('Answer')).not.toBeInTheDocument();
    expect(screen.queryByText('Review answer')).not.toBeInTheDocument();
  });

  it('opens an image cloze on the question image and keeps the answer area below it', () => {
    const image = `![Map](asset://${hash}.png)`;
    const props = createProps(true);
    const article = props.surface.readableArticle!;
    const card = props.surface.effectiveReviewSession.currentCard!;
    props.workspaceSync.state.workspace_snapshot!.nodesById['item-1']!.anchorLink = {
      id: 'cloze-1', kind: 'cloze', locator: { attachmentId: hash, height: 0.2, width: 0.3, x: 0.1, y: 0.2 }
    };
    article.content = image;
    card.reveal = image;
    const hidden = () => getImageClozeEditorPresentation('item-1')?.hiddenRegionIds;
    const view = renderWithLocalization(<CompanionShellReadableArticle {...props} />);
    expect(hidden()).toEqual(['cloze-1']);

    props.surface.isAnswerRevealed = true;
    view.rerender(<CompanionShellReadableArticle {...props} />);
    expect(screen.getAllByText(image)).toHaveLength(2);
    expect(getImageClozeEditorPresentation('item-1::answer')?.repeatedImageKeys).toHaveLength(1);
    expect(hidden()).toEqual([]);

    card.reveal = `${image} Paris`;
    view.rerender(<CompanionShellReadableArticle {...props} />);
    expect(screen.getByText(`${image} Paris`)).toBeInTheDocument();
    expect(hidden()).toEqual([]);

    article.content = 'Where is this?';
    view.rerender(<CompanionShellReadableArticle {...props} />);
    expect(hidden()).toEqual(['cloze-1']);
  });
});
