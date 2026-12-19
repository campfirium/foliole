import { useCallback, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';

export const FOLDER_LIST_VIEWS_CALLOUT_STORAGE_KEY = 'foliole-folder-list-views-preview-callout-dismissed';

function readDismissed() {
  try {
    return window.localStorage.getItem(FOLDER_LIST_VIEWS_CALLOUT_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

function writeDismissed() {
  try {
    window.localStorage.setItem(FOLDER_LIST_VIEWS_CALLOUT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

/** One-time discovery state for the custom folder-list views preview callout. */
export function useFolderListViewCallout(disabled: boolean) {
  const [dismissed, setDismissed] = useState(readDismissed);
  const visible = !disabled && !dismissed;
  const dismiss = useCallback(() => {
    writeDismissed();
    setDismissed(true);
  }, []);
  useDismissibleSurface({ enabled: visible, onDismiss: dismiss });
  return { dismiss, visible };
}

/** Floating callout anchored beneath the view icon button with a Preview badge. */
export function FolderListViewCallout({ onDismiss, visible }: {
  onDismiss: () => void;
  visible: boolean;
}) {
  const t = useTranslation();
  if (!visible) return null;
  return (
    <div
      aria-label={t('desktop.folderList.view.callout.title')}
      className="absolute right-0 top-full z-local-raised mt-2.5 w-[316px] max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--app-control-border-color)] bg-[var(--role-popover-bg,var(--role-content-bg))] p-3.5 text-left shadow-md"
      data-testid="folder-list-view-callout"
      role="status"
    >
      <span
        aria-hidden="true"
        className="absolute -top-[6px] right-[11px] h-2.5 w-2.5 rotate-45 border-l border-t border-[var(--app-control-border-color)] bg-[var(--role-popover-bg,var(--role-content-bg))]"
      />
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className="text-[13.5px] font-medium leading-5 text-foreground">
            {t('desktop.folderList.view.callout.title')}
          </span>
          <span className="inline-flex items-center rounded-sm bg-[rgb(var(--role-accent-rgb)/0.12)] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[rgb(var(--role-accent-rgb))]">
            {t('desktop.folderList.view.callout.badge')}
          </span>
        </div>
        <button
          aria-label={t('desktop.folderList.view.callout.close')}
          className="-mr-1 -mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-[13px] text-foreground/45 transition-colors hover:bg-[rgb(var(--role-ink-rgb)/0.06)] hover:text-foreground"
          onClick={(event) => {
            event.stopPropagation();
            onDismiss();
          }}
          type="button"
        >
          ✕
        </button>
      </div>
      <p className="mt-1.5 text-[12.5px] leading-[1.6] text-foreground/66">
        {t('desktop.folderList.view.callout.body')}
      </p>
    </div>
  );
}
