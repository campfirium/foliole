import { useCallback, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';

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

/** A one-time line above the list announcing custom views; only its own buttons retire it. */
export function FolderListViewCallout({ isEditing, onEdit }: { isEditing: boolean; onEdit: () => void }) {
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
      className="mb-1 flex items-center gap-4 border-b border-[var(--role-content-line)] py-1.5 text-sm"
      data-testid="folder-list-view-callout"
      data-view-edit="tip"
      role="status"
    >
      <p className="m-0 min-w-0 flex-1 text-foreground/64">
        <span className="font-medium text-foreground">{t('desktop.folderList.view.callout.title')}</span>
        {' · '}
        {t('desktop.folderList.view.callout.body')}
      </p>
      <button
        className="h-8 shrink-0 rounded-md px-2 font-medium text-foreground transition-colors hover:bg-[rgb(var(--role-ink-rgb)/0.04)]"
        onClick={() => {
          dismiss();
          onEdit();
        }}
        type="button"
      >
        {t('desktop.folderList.view.edit')}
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
