import { useCallback, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { FolderListLayoutIcon } from './FolderListViewIcons';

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

/** A one-time notice above the list announcing custom views; only its own buttons retire it. */
export function FolderListViewCallout({ isEditing, onExplore }: { isEditing: boolean; onExplore: () => void }) {
  const t = useTranslation();
  const [dismissed, setDismissed] = useState(readDismissed);
  const dismiss = useCallback(() => {
    writeDismissed();
    setDismissed(true);
  }, []);
  if (dismissed || isEditing) return null;
  return (
    <div
      aria-label={t('desktop.folderList.view.callout.title')}
      className="my-2 flex items-center gap-3 rounded-lg bg-[rgb(var(--role-accent-rgb)/0.06)] px-4 py-3 text-sm"
      data-testid="folder-list-view-callout"
      data-view-edit="tip"
      role="status"
    >
      <span aria-hidden="true" className="inline-flex shrink-0 text-[rgb(var(--role-accent-rgb))]">
        <FolderListLayoutIcon layout="table" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 font-medium leading-5 text-foreground">{t('desktop.folderList.view.callout.title')}</p>
        <p className="m-0 mt-0.5 leading-5 text-foreground/64">{t('desktop.folderList.view.callout.body')}</p>
      </div>
      <button
        className="h-8 shrink-0 rounded-md px-2 font-medium text-[rgb(var(--role-accent-rgb))] transition-colors hover:bg-[rgb(var(--role-accent-rgb)/0.1)]"
        onClick={() => {
          dismiss();
          onExplore();
        }}
        type="button"
      >
        {t('desktop.folderList.view.callout.action')}
      </button>
      <button
        aria-label={t('desktop.folderList.view.callout.close')}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-foreground/45 transition-colors hover:bg-[rgb(var(--role-ink-rgb)/0.04)] hover:text-foreground"
        onClick={dismiss}
        type="button"
      >
        ✕
      </button>
    </div>
  );
}
