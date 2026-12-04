import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { isDesktopRuntime } from '../../../shared/platform/runtime';
import { resolveRuntimeOperatingSystem } from '../../../shared/platform/runtime/operatingSystem';

/** Windows refuses to rename the parents of a folder that is being watched. */
export function SettingsExternalFoldersWindowsNote() {
  const t = useTranslation();
  if (!isDesktopRuntime() || resolveRuntimeOperatingSystem() !== 'windows') return null;
  return (
    <p className="max-w-[760px] text-sm leading-6 text-muted-foreground">
      {t('settings.category.externalSearch.windowsParentLockNote')}
    </p>
  );
}
