import { useCommandShortcutMap } from '../../features/settings/context/hotkeySettingsContext';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { appFloatingSurfaceClassName } from '../../shared/ui';

import { getImmersiveReadingShortcuts, type ImmersiveReadingShortcut } from './immersiveReadingShortcuts';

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
  const rows = groupShortcutsByAction(getImmersiveReadingShortcuts(shortcutMap));

  return (
    <aside
      aria-label={t('desktop.immersiveShortcuts.aria')}
      aria-live="polite"
      className={appFloatingSurfaceClassName('popover', 'pointer-events-none absolute right-4 bottom-4 z-surface-raised w-80 px-4 py-3.5')}
    >
      <h2 className="m-0 text-ui-md font-semibold leading-5 text-foreground/88">{t('desktop.immersiveShortcuts.title')}</h2>
      <ul className="m-0 mt-3 list-none border-t border-[var(--app-floating-divider-color)] p-0 pt-2">
        {rows.map((row) => (
          <li
            aria-keyshortcuts={row.ariaKeyShortcuts.join(' ')}
            className="flex items-center justify-between gap-3 py-1 text-ui-base text-foreground/80"
            key={row.summaryKey}
          >
            <span>{t(row.summaryKey)}</span>
            <span className="flex shrink-0 items-center gap-1">
              {row.keys.map((key) => (
                <kbd
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-[var(--app-floating-item-active-bg)] px-1.5 font-sans text-ui-xs font-medium text-[color:var(--role-floating-text-muted)]"
                  key={key}
                >
                  {key}
                </kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
