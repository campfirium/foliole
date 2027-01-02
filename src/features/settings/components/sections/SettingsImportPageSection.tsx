import type { ReactNode } from 'react';

import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { isDesktopRuntime } from '../../../../shared/platform/runtime';
import { SettingsSection } from '../../../../shared/ui';
import { SettingsSuperMemoImport } from '../../../import/components/SettingsSuperMemoImport';
import { SETTINGS_SUPER_MEMO_SEARCH_ROW_ID } from '../../model/settingsSearchRowCatalog';

import { SettingsCaptureSection } from './SettingsCaptureSection';
import { ImportPathRows } from './settingsImportSectionLibraryRows';
import type { SettingsImportSectionProps } from './settingsImportSectionTypes';
import { SettingsWebClipperRow } from './SettingsWebClipperRow';

/** Settings → Import: everything that brings material in, except sources that have a page of their own. */
export function SettingsImportPageSection(props: SettingsImportSectionProps & {
  previewDesktopSettings?: boolean;
  webPageRulesContent?: ReactNode;
}) {
  const t = useTranslation();
  const showDesktopGroups = !props.previewDesktopSettings && isDesktopRuntime();
  return (
    <>
      <SettingsCaptureSection />
      <SettingsSection ariaLabel={t('settings.library.importSectionAria')} title={t('settings.library.importTitle')}>
        <ImportPathRows {...props} />
      </SettingsSection>
      {showDesktopGroups ? (
        <SettingsSection ariaLabel={t('settings.import.clipper.title')}>
          <SettingsWebClipperRow />
        </SettingsSection>
      ) : null}
      {props.webPageRulesContent}
      {showDesktopGroups ? (
        <SettingsSection searchRowId={SETTINGS_SUPER_MEMO_SEARCH_ROW_ID} title={t('settings.general.dataMigration.section')}>
          <SettingsSuperMemoImport />
        </SettingsSection>
      ) : null}
    </>
  );
}
