import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderWithLocalization } from '../shared/localization/testLocalization';
import {
  getResolvedCompanionNavPreferences,
  resetCompanionNavPreferencesForTests
} from '../shared/platform/companion/settings/companionNavPreferencesStore';

import { CompanionNavSettingsContent } from './CompanionNavSettingsContent';

afterEach(() => {
  resetCompanionNavPreferencesForTests();
});

describe('CompanionNavSettingsContent', () => {
  it('locks the last remaining library search bar switch while Feed is enabled', () => {
    renderWithLocalization(<CompanionNavSettingsContent />);

    const directorySwitch = screen.getByTestId('companion-settings-searchbar-directory');
    const browseSwitch = screen.getByTestId('companion-settings-searchbar-browse');
    expect(directorySwitch).toHaveAttribute('aria-checked', 'true');
    expect(browseSwitch).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('companion-settings-searchbar-feed')).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(directorySwitch);
    expect(directorySwitch).toHaveAttribute('aria-checked', 'false');
    expect(browseSwitch).toBeDisabled();
    expect(screen.getByText('Keep at least one library search bar on while Feed is in the bottom bar.')).toBeInTheDocument();
  });

  it('hides the Feed search bar row and unlocks both library search bar switches when Feed is disabled', () => {
    renderWithLocalization(<CompanionNavSettingsContent />);

    fireEvent.click(screen.getByTestId('companion-settings-feed-enabled'));
    expect(getResolvedCompanionNavPreferences().feedEnabled).toBe(false);
    expect(screen.queryByTestId('companion-settings-searchbar-feed')).not.toBeInTheDocument();

    const directorySwitch = screen.getByTestId('companion-settings-searchbar-directory');
    const browseSwitch = screen.getByTestId('companion-settings-searchbar-browse');
    expect(directorySwitch).toHaveAttribute('aria-checked', 'false');
    expect(browseSwitch).toHaveAttribute('aria-checked', 'false');
    expect(directorySwitch).not.toBeDisabled();
    expect(browseSwitch).not.toBeDisabled();

    fireEvent.click(directorySwitch);
    expect(getResolvedCompanionNavPreferences().showDirectorySearchBar).toBe(true);
  });
});
