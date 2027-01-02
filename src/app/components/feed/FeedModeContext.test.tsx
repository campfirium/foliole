import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { WorkspaceRailSettingsProvider } from '../../../features/settings/context/WorkspaceRailSettingsProvider';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import { WorkspaceSideToolbar } from '../WorkspaceSideToolbar';

import { FeedModeSwap } from './FeedModeColumns';
import { FeedModeProvider } from './FeedModeContext';
import { closeFeedView, openFeedView, openWhatsNewView, useFeedViewOpen } from './feedViewStore';

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

afterEach(() => {
  act(() => closeFeedView());
});

function Column() {
  return (
    <FeedModeSwap layer={() => <p>feed layer</p>} whatsNewLayer={<p>whats new layer</p>}>
      <p data-testid="library">library</p>
    </FeedModeSwap>
  );
}

it('shows Feed over a column without remounting the library underneath', () => {
  renderWithLocalization(<FeedModeProvider onOpenNode={vi.fn()} onOpenSettings={vi.fn()} onOpenWebPageRules={vi.fn()}><Column /></FeedModeProvider>);
  const library = screen.getByTestId('library');
  expect(screen.queryByText('feed layer')).toBeNull();

  act(() => openFeedView());
  expect(screen.getByText('feed layer')).toBeTruthy();
  expect(screen.getByTestId('library')).toBe(library);
  expect(library.parentElement?.hasAttribute('inert')).toBe(true);
  expect(library.parentElement?.getAttribute('aria-hidden')).toBe('true');
  expect(library.parentElement?.className).toContain('invisible');
  expect(document.querySelector('[data-feed-mode-layer]')?.className).toContain('z-local-raised');
  // The layer stays under the column dividers, which must remain grabbable over it.
  expect(document.querySelector('[data-feed-mode-layer]')?.className).not.toContain('z-surface');

  act(() => closeFeedView());
  expect(screen.queryByText('feed layer')).toBeNull();
  expect(screen.getByTestId('library')).toBe(library);
  expect(library.parentElement?.hasAttribute('inert')).toBe(false);
  expect(library.parentElement?.className).not.toContain('invisible');
});

it("lets What's New and Feed take each other's place over the library", () => {
  renderWithLocalization(<FeedModeProvider onOpenNode={vi.fn()} onOpenSettings={vi.fn()} onOpenWebPageRules={vi.fn()}><Column /></FeedModeProvider>);
  act(() => openWhatsNewView());
  expect(screen.getByText('whats new layer')).toBeInTheDocument();
  expect(screen.getByTestId('library').parentElement?.hasAttribute('inert')).toBe(true);

  act(() => openFeedView());
  expect(screen.queryByText('whats new layer')).toBeNull();
  act(() => openWhatsNewView());
  expect(screen.queryByText('feed layer')).toBeNull();

  act(() => closeFeedView());
  expect(screen.queryByText('whats new layer')).toBeNull();
  expect(screen.getByTestId('library').parentElement?.hasAttribute('inert')).toBe(false);
});

function FeedOpenProbe() {
  return <span data-testid="feed-open">{String(useFeedViewOpen())}</span>;
}

it('keeps Feed open when a global tool runs from the rail', () => {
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
  fireEvent.click(screen.getByRole('button', { name: /search/i }));
  expect(onRunRailAction).toHaveBeenCalledWith(APP_COMMAND_IDS.openWorkspaceSearch);
  expect(screen.getByTestId('feed-open').textContent).toBe('true');
});
