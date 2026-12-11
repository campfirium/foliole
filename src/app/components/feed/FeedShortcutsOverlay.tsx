import { useCommandShortcutMap } from '../../../features/settings/context/hotkeySettingsContext';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { ShortcutsListOverlay } from '../ShortcutsListOverlay';

import { getFeedShortcutRows } from './feedShortcutCommands';

export function FeedShortcutsOverlay() {
  const t = useTranslation();
  const shortcutMap = useCommandShortcutMap();
  const rows = getFeedShortcutRows(shortcutMap).map(({ summaryKey, ...row }) => ({ ...row, id: summaryKey, label: t(summaryKey) }));
  return <ShortcutsListOverlay ariaLabel={t('desktop.feed.shortcuts.aria')} rows={rows} title={t('desktop.feed.shortcuts.title')} />;
}
