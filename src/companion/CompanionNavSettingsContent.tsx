import { useTranslation } from '../shared/localization/LocalizationProvider';
import {
  setCompanionFeedEnabled,
  setCompanionSearchBarEnabled,
  useCompanionNavPreferences
} from '../shared/platform/companion/settings/companionNavPreferencesStore';
import { AppSwitch, SettingsSection } from '../shared/ui';

import { CompanionSettingRow } from './CompanionSettingRow';

function CompactSwitchRow(props: {
  checked: boolean;
  disabled?: boolean;
  hint?: string | undefined;
  onChange(checked: boolean): void;
  testId: string;
  title: string;
}) {
  return (
    <div className="border-b border-companion-divider py-3 last:border-b-0">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span className="text-ui-lg font-normal text-foreground">{props.title}</span>
        <AppSwitch
          aria-label={props.title}
          checked={props.checked}
          data-testid={props.testId}
          disabled={props.disabled}
          onCheckedChange={props.onChange}
        />
      </div>
      {props.hint ? <p className="mt-1 text-sm leading-5 text-companion-text-secondary">{props.hint}</p> : null}
    </div>
  );
}

export function CompanionNavSettingsContent() {
  const t = useTranslation();
  const prefs = useCompanionNavPreferences();
  const keepOneHint = t('companion.settings.navigation.searchBars.keepOneHint');
  return (
    <section className="pb-6">
      <CompanionSettingRow
        description={t('companion.settings.navigation.feedEnabled.description')}
        title={t('companion.settings.navigation.feedEnabled.title')}
      >
        <AppSwitch
          aria-label={t('companion.settings.navigation.feedEnabled.title')}
          checked={prefs.feedEnabled}
          data-testid="companion-settings-feed-enabled"
          onCheckedChange={checked => void setCompanionFeedEnabled(checked)}
        />
      </CompanionSettingRow>
      <SettingsSection
        ariaLabel={t('companion.settings.navigation.searchBars.title')}
        title={t('companion.settings.navigation.searchBars.title')}
      >
        <CompactSwitchRow
          checked={prefs.showDirectorySearchBar}
          disabled={prefs.showDirectorySearchBar && !prefs.canDisableDirectorySearchBar}
          hint={prefs.showDirectorySearchBar && !prefs.canDisableDirectorySearchBar ? keepOneHint : undefined}
          onChange={checked => void setCompanionSearchBarEnabled('directory', checked)}
          testId="companion-settings-searchbar-directory"
          title={t('companion.settings.navigation.searchBars.directory')}
        />
        <CompactSwitchRow
          checked={prefs.showBrowseSearchBar}
          disabled={prefs.showBrowseSearchBar && !prefs.canDisableBrowseSearchBar}
          hint={prefs.showBrowseSearchBar && !prefs.canDisableBrowseSearchBar ? keepOneHint : undefined}
          onChange={checked => void setCompanionSearchBarEnabled('browse', checked)}
          testId="companion-settings-searchbar-browse"
          title={t('companion.settings.navigation.searchBars.browse')}
        />
        {prefs.feedEnabled ? (
          <CompactSwitchRow
            checked={prefs.showFeedSearchBar}
            onChange={checked => void setCompanionSearchBarEnabled('feed', checked)}
            testId="companion-settings-searchbar-feed"
            title={t('companion.settings.navigation.searchBars.feed')}
          />
        ) : null}
      </SettingsSection>
    </section>
  );
}
