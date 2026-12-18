import { fireEvent, screen } from '@testing-library/react';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';

import { FeedLibrarySection } from './FeedLibrarySection';
import { makeFeedModeValue } from './feedMode.testSupport';

const { subscriptions } = makeFeedModeValue().model;

vi.mock('../../../shared/platform/runtime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/platform/runtime')>()),
  isDesktopRuntime: () => true
}));
vi.mock('./useFeedViewModel', () => ({
  useFeedRemoteSources: () => [],
  useFeedSubscriptions: () => subscriptions
}));

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

beforeEach(() => window.localStorage.clear());

it('starts closed, then shows its groups folded with ungrouped feeds directly under it', () => {
  const onOpen = vi.fn();
  renderWithLocalization(
    <FeedLibrarySection isExternalViewOpen={false} onOpenExternalSelection={onOpen} selection={{ kind: 'root' }} />
  );

  expect(screen.queryByText('Tech')).toBeNull();
  fireEvent.click(screen.getByText('Feeds'));
  expect(onOpen).toHaveBeenLastCalledWith({ kind: 'feed', sourceId: null });
  expect(screen.queryByText('Tech')).toBeNull();

  fireEvent.keyDown(screen.getByRole('treeitem', { name: /^Feeds/ }), { key: 'ArrowRight' });
  expect(screen.getByText('Probe Feed')).toBeInTheDocument();
  expect(screen.queryByText('Simon Willison')).toBeNull();
  expect(screen.queryByText('Not in a group')).toBeNull();

  fireEvent.click(screen.getByText('Tech'));
  expect(onOpen).toHaveBeenLastCalledWith({ groupName: 'Tech', kind: 'feed', sourceId: null });
  fireEvent.keyDown(screen.getByRole('treeitem', { name: /^Tech/ }), { key: 'ArrowRight' });
  expect(screen.getByText('Simon Willison')).toBeInTheDocument();
});
