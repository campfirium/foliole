import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { WorkspaceRailSettingsProvider } from '../../../features/settings/context/WorkspaceRailSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import { WorkspaceSideToolbar } from '../WorkspaceSideToolbar';

import { FeedModeSwap } from './FeedModeColumns';
import { FeedModeProvider } from './FeedModeContext';
import { closeFeedView, openFeedView, useFeedViewOpen } from './feedViewStore';

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

afterEach(() => {
  act(() => closeFeedView());
});

function Column() {
  return (
    <FeedModeSwap layer={() => <p>feed layer</p>}>
      <p data-testid="library">library</p>
    </FeedModeSwap>
  );
}

it('shows Feed over a column without remounting the library underneath', () => {
  renderWithLocalization(<FeedModeProvider onOpenNode={vi.fn()} onOpenSettings={vi.fn()}><Column /></FeedModeProvider>);
  const library = screen.getByTestId('library');
  expect(screen.queryByText('feed layer')).toBeNull();

  act(() => openFeedView());
  expect(screen.getByText('feed layer')).toBeTruthy();
  expect(screen.getByTestId('library')).toBe(library);
  expect(library.parentElement?.hasAttribute('inert')).toBe(true);
  expect(library.parentElement?.getAttribute('aria-hidden')).toBe('true');

  act(() => closeFeedView());
  expect(screen.queryByText('feed layer')).toBeNull();
  expect(screen.getByTestId('library')).toBe(library);
  expect(library.parentElement?.hasAttribute('inert')).toBe(false);
});

function FeedOpenProbe() {
  return <span data-testid="feed-open">{String(useFeedViewOpen())}</span>;
}

it('leaves Feed when another rail item runs', () => {
  const onRunRailAction = vi.fn();
  renderWithLocalization(
    <AppearanceSettingsProvider>
      <WorkspaceRailSettingsProvider>
        <WorkspaceSideToolbar
          canStartStudyMode
          isSettingsOpen={false}
          isStudyMode={false}
          onOpenSettings={vi.fn()}
          onRunRailAction={onRunRailAction}
          onStartClipboardImport={vi.fn()}
          onStartImport={vi.fn()}
          onToggleReviewSession={vi.fn()}
        />
        <FeedOpenProbe />
      </WorkspaceRailSettingsProvider>
    </AppearanceSettingsProvider>
  );
  act(() => openFeedView());
  const other = screen.getAllByRole('button').find((button) => {
    const label = button.getAttribute('aria-label') ?? '';
    return label && !/feed|theme|appearance|settings/i.test(label) && !button.hasAttribute('aria-pressed');
  });
  expect(other).toBeTruthy();
  fireEvent.click(other!);
  expect(screen.getByTestId('feed-open').textContent).toBe('false');
});
