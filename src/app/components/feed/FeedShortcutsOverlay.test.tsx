import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';

import { CommandShortcutMapContext } from '../../../features/settings/context/hotkeySettingsContext';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';
import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';

import { FeedShortcutsOverlay } from './FeedShortcutsOverlay';

it('lists the Feed keys as currently set, with ? and Esc', () => {
  render(
    <LocalizationProvider>
      <CommandShortcutMapContext.Provider value={{ [APP_COMMAND_IDS.feedSave]: { primary: { key: 'l' } } }}>
        <FeedShortcutsOverlay />
      </CommandShortcutMapContext.Provider>
    </LocalizationProvider>
  );
  const list = screen.getByRole('complementary', { name: 'Feed shortcuts' });
  expect(within(list).getByText('Save to library').closest('li')).toHaveTextContent('L');
  expect(within(list).getByText('Next post').closest('li')).toHaveTextContent('J');
  expect(within(list).getByText('Shortcut list').closest('li')).toHaveTextContent('?');
  expect(within(list).getByText('Close list or search').closest('li')).toHaveTextContent('Esc');
});
