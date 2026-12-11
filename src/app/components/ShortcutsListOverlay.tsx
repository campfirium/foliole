import { appFloatingSurfaceClassName } from '../../shared/ui';

export interface ShortcutsListRow {
  ariaKeyShortcuts: string;
  id: string;
  keys: string[];
  label: string;
}

/** The ? list of a mode's shortcuts, one row per action, floating over the lower right corner. */
export function ShortcutsListOverlay({ ariaLabel, rows, title }: { ariaLabel: string; rows: ShortcutsListRow[]; title: string }) {
  return (
    <aside
      aria-label={ariaLabel}
      aria-live="polite"
      className={appFloatingSurfaceClassName('popover', 'pointer-events-none absolute right-4 bottom-4 z-surface-raised w-80 px-4 py-3.5')}
    >
      <h2 className="m-0 text-ui-md font-semibold leading-5 text-foreground/88">{title}</h2>
      <ul className="m-0 mt-3 list-none border-t border-[var(--app-floating-divider-color)] p-0 pt-2">
        {rows.map((row) => (
          <li
            aria-keyshortcuts={row.ariaKeyShortcuts}
            className="flex items-center justify-between gap-3 py-1 text-ui-base text-foreground/80"
            key={row.id}
          >
            <span>{row.label}</span>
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
