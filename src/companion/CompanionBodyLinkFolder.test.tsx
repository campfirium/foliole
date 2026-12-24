import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../shared/localization/testLocalization';

import { CompanionShellReadableArticle } from './CompanionShellReadableArticle';
import { useCompanionArticleSurface } from './useCompanionArticleSurface';
import { createFloatingBar, createWorkspaceSync } from './useCompanionArticleSurfaceTestSupport';

vi.mock('@/features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: (props: { onOpenExternalLink?: (request: { href: string }) => void }) => <>
    {['folder-1', 'article-2'].map(id => <button key={id} type="button"
      onClick={() => props.onOpenExternalLink?.({ href: `foliole://node/${id}` })}>{`Link to ${id}`}</button>)}
  </>
}));

const workspaceSync = createWorkspaceSync();

function Reader() {
  const surface = useCompanionArticleSurface(workspaceSync, createFloatingBar());
  return <>
    <button type="button" onClick={() => surface.handleSelectRecentArticle('article-1')}>Read first</button>
    <output data-testid="folder">{surface.browsedFolder?.nodeId}</output>
    <output data-testid="article">{surface.readableArticle?.nodeId}</output>
    <output data-testid="return">{String(Boolean(surface.returnFromBacklink))}</output>
    <CompanionShellReadableArticle surface={surface} workspaceSync={workspaceSync} onExit={surface.handleExitBrowseArticle} />
  </>;
}

it('opens a linked folder as its listing and a linked topic as an article with a way back', () => {
  renderWithLocalization(<Reader />);
  fireEvent.click(screen.getByText('Read first'));
  fireEvent.click(screen.getByText('Link to article-2'));
  expect(screen.getByTestId('article')).toHaveTextContent('article-2');
  expect(screen.getByTestId('return')).toHaveTextContent('true');
  fireEvent.click(screen.getByText('Link to folder-1'));
  expect(screen.getByTestId('folder')).toHaveTextContent('folder-1');
});
