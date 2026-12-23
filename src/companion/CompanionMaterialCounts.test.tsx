import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { createOutlineFixture } from '../features/editor/model/documentOutlineNavigation.testSupport';
import { renderWithLocalization } from '../shared/localization/testLocalization';
import { resolveCompanionDirectoryCounts } from '../shared/platform/companion/browse/companionDirectoryCounts';

import { OutlineSheet } from './CompanionReadingSheets';
import { RecentArticleList } from './CompanionRecentArticleList';

function article(nodeId: string) {
  return { nodeId, title: nodeId, preview: null, folderLabel: 'Inbox', authorLabel: null, updatedAt: '2026-04-21T10:00:00.000Z' };
}

it('describes a Browse row with its totals and leaves a row without material unmarked', () => {
  const fixture = createOutlineFixture();
  const snapshot = fixture.snapshot as WorkspaceSnapshot;
  const counts = resolveCompanionDirectoryCounts(snapshot).countMaterial('node-1');
  expect(counts.excerpts).toBeGreaterThan(0);
  expect(counts.items).toBeGreaterThan(0);
  renderWithLocalization(<RecentArticleList currentArticleId={null} onSelectArticle={vi.fn()}
    recentArticles={[article('node-1'), article('item')]} snapshot={snapshot} />);
  const row = screen.getByRole('button', { name: 'Open topic node-1' });
  expect(row).toHaveAccessibleDescription(
    `${counts.excerpts} excerpt${counts.excerpts === 1 ? '' : 's'} ${counts.items} Item${counts.items === 1 ? '' : 's'}`);
  const empty = screen.getByRole('button', { name: 'Open topic item' });
  expect(empty).not.toHaveAccessibleDescription();
  expect(empty.querySelector('[data-node-icon]')).toBeNull();
});

it('shows the same totals beside the Outline title', () => {
  const fixture = createOutlineFixture();
  renderWithLocalization(<OutlineSheet content={fixture.article().content} nodeId="node-1" snapshot={fixture.snapshot}
    textAnchorDecorations={fixture.article().textAnchorDecorations} open onOpenChange={vi.fn()} onSelect={vi.fn()} />);
  expect(document.querySelectorAll('.companion-material-counts [data-node-icon]')).toHaveLength(2);
});
