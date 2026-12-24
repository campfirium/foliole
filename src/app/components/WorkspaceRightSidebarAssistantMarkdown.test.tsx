import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { subscribeNodeLinkOpen } from '../../shared/platform/runtime/nodeLinkOpen';

import { WorkspaceRightSidebarAssistantMarkdown } from './WorkspaceRightSidebarAssistantMarkdown';

it('opens a Foliole link in the app and leaves web links and unknown schemes as they were', () => {
  const opened = vi.fn();
  const unsubscribe = subscribeNodeLinkOpen(opened);
  try {
    render(<WorkspaceRightSidebarAssistantMarkdown source="[Topic](foliole://node/node-1) [Site](https://example.com) [Bad](foliole://x)" />);

    expect(fireEvent.click(screen.getByRole('link', { name: 'Topic' }))).toBe(false);
    expect(opened).toHaveBeenCalledWith('node-1');
    expect(fireEvent.click(screen.getByRole('link', { name: 'Site' }))).toBe(true);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('link', { name: 'Bad' })).toBeNull();
  } finally {
    unsubscribe();
  }
});
