import { ArrowUpRight } from 'lucide-react';

import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { openExternalUrl } from '../../../../shared/platform/runtimeExternalNavigation';
import { WEB_CLIPPER_STORE_LINKS } from '../../../../shared/platform/webClipperLinks';
import { SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME, SettingsControlSlot, SettingsRow } from '../../../../shared/ui';
import { settingsSearchRowProps } from '../../model/settingsSearch';
import { SETTINGS_WEB_CLIPPER_SEARCH_ROW_ID } from '../../model/settingsSearchRowCatalog';
import { useLocalizedSettingsSearchRow } from '../useLocalizedSettingsSearchRows';

import { SettingsSupportButton } from './SettingsSupportButton';

const STORES = [
  { label: 'Chrome Web Store', url: WEB_CLIPPER_STORE_LINKS.chrome },
  { label: 'Firefox Add-ons', url: WEB_CLIPPER_STORE_LINKS.firefox }
];

/** Always listed: the app cannot tell whether the extension is installed in a browser. */
export function SettingsWebClipperRow() {
  const t = useTranslation();
  const searchRow = useLocalizedSettingsSearchRow(SETTINGS_WEB_CLIPPER_SEARCH_ROW_ID);
  return (
    <SettingsRow {...settingsSearchRowProps(searchRow)} title={t('settings.import.clipper.title')}>
      <SettingsControlSlot className={`${SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME} flex-wrap`}>
        {STORES.map((store) => (
          <SettingsSupportButton key={store.url} onRunAction={() => void openExternalUrl(store.url)}>
            {store.label}
            <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.75} />
          </SettingsSupportButton>
        ))}
      </SettingsControlSlot>
    </SettingsRow>
  );
}
