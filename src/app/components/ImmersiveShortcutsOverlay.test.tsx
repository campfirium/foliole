import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { CommandShortcutMapContext } from '../../features/settings/context/hotkeySettingsContext';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { ImmersiveShortcutsOverlay } from './ImmersiveShortcutsOverlay';

vi.mock('../../shared/platform/runtime/operatingSystem', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../shared/platform/runtime/operatingSystem')>(),
  usesMacShortcutProjection: () => true
}));

function renderOverlay(shortcutMap: Record<string, { primary: { key: string } }> = {}) {
  return renderWithLocalization(
    <CommandShortcutMapContext.Provider value={shortcutMap}>
      <ImmersiveShortcutsOverlay visible />
    </CommandShortcutMapContext.Provider>
  );
}

it('renders the registered immersive reading shortcuts', () => {
  renderOverlay({ 'editor.toggleImmersiveMode': { primary: { key: 'F11' } } });

  expect(screen.getByLabelText('Reading Mode shortcuts')).toHaveTextContent('Toggle Reading Mode');
  expect(screen.getByLabelText('Reading Mode shortcuts')).toHaveAttribute('aria-live', 'polite');
  expect(screen.getByText('F11')).toBeInTheDocument();
  expect(screen.getByText('Toggle Reading Mode').closest('li')).toHaveAttribute('aria-keyshortcuts', 'F11');
  expect(screen.getByText('↓')).toBeInTheDocument();
  expect(screen.getByText('↓').closest('li')).toHaveTextContent('Next paragraph');
  expect(screen.getByText('↓').closest('li')).toHaveAttribute('aria-keyshortcuts', 'Space ArrowDown');
  expect(screen.getByText('↑')).toBeInTheDocument();
});

it('lists each action once with all of its keys side by side', () => {
  renderOverlay();

  expect(screen.getAllByText('Next paragraph')).toHaveLength(1);
  expect(screen.getAllByText('Previous paragraph')).toHaveLength(1);
  const nextRow = screen.getByText('Next paragraph').closest('li')!;
  expect(Array.from(nextRow.querySelectorAll('kbd'), (key) => key.textContent)).toEqual(['Space', '↓']);
});

it('does not advertise F11 for immersive reading in the browser host', () => {
  renderOverlay();

  expect(screen.queryByText('F11')).not.toBeInTheDocument();
  expect(screen.queryByText('Toggle Reading Mode')).not.toBeInTheDocument();
  expect(screen.getByText('↓')).toBeInTheDocument();
});

it('shows the configured immersive reading shortcut instead of F11', () => {
  renderOverlay({ 'editor.toggleImmersiveMode': { primary: { key: 'F10' } } });

  expect(screen.getByText('F10')).toBeInTheDocument();
  expect(screen.queryByText('F11')).not.toBeInTheDocument();
});

it('lists rebound reading keys and drops cleared ones', () => {
  renderWithLocalization(
    <CommandShortcutMapContext.Provider value={{
      'immersive.nextParagraph': { primary: { key: 'j' } },
      'immersive.toggleOutline': undefined
    }}>
      <ImmersiveShortcutsOverlay visible />
    </CommandShortcutMapContext.Provider>
  );

  expect(screen.getByText('Next paragraph').closest('li')).toHaveTextContent('J');
  expect(screen.queryByText('↓')).not.toBeInTheDocument();
  expect(screen.queryByText('Toggle outline')).not.toBeInTheDocument();
  expect(screen.getByText('Highlight paragraph').closest('li')).toHaveTextContent('H');
});
