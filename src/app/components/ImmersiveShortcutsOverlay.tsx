import { useCommandShortcutMap } from '../../features/settings/context/hotkeySettingsContext';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { getImmersiveReadingShortcuts, type ImmersiveReadingShortcut } from './immersiveReadingShortcuts';
import { ShortcutsListOverlay } from './ShortcutsListOverlay';

interface ImmersiveShortcutRow {
  ariaKeyShortcuts: string[];
  keys: string[];
  summaryKey: ImmersiveReadingShortcut['summaryKey'];
}

// One row per action, so alternatives such as Space and ↓ sit side by side instead of repeating the label.
function groupShortcutsByAction(shortcuts: ImmersiveReadingShortcut[]) {
  const rows = new Map<string, ImmersiveShortcutRow>();
  for (const shortcut of shortcuts) {
    const row = rows.get(shortcut.summaryKey) ?? { ariaKeyShortcuts: [], keys: [], summaryKey: shortcut.summaryKey };
    row.keys.push(shortcut.key);
    if (shortcut.ariaKeyShortcuts) row.ariaKeyShortcuts.push(shortcut.ariaKeyShortcuts);
    rows.set(shortcut.summaryKey, row);
  }
  return [...rows.values()];
}

export function ImmersiveShortcutsOverlay({ visible }: { visible: boolean }) {
  const t = useTranslation();
  const shortcutMap = useCommandShortcutMap();
  if (!visible) {
    return null;
  }
  const rows = groupShortcutsByAction(getImmersiveReadingShortcuts(shortcutMap)).map((row) => ({
    ariaKeyShortcuts: row.ariaKeyShortcuts.join(' '),
    id: row.summaryKey,
    keys: row.keys,
    label: t(row.summaryKey)
  }));

  return <ShortcutsListOverlay ariaLabel={t('desktop.immersiveShortcuts.aria')} rows={rows} title={t('desktop.immersiveShortcuts.title')} />;
}
