import { useState, type MouseEvent as ReactMouseEvent } from 'react';

import {
  FOLDER_LIST_COLUMN_MAX_PX,
  FOLDER_LIST_COLUMN_MIN_PX,
  type FolderListField
} from '../../../lib/platform/folderListViewLook';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { folderListFieldLabel } from './folderListFieldLabels';
import { defaultFolderListColumnWidth } from './folderListTableColumns';

function clampWidth(value: number) {
  return Math.round(Math.max(FOLDER_LIST_COLUMN_MIN_PX, Math.min(FOLDER_LIST_COLUMN_MAX_PX, value)));
}

/** Drag handle at the right edge of a table column header; double-click resets to the default width. */
export function FolderListColumnResizer({ field, onCommit, onPreview }: {
  field: FolderListField;
  onCommit: (field: FolderListField, width: number | null) => void;
  onPreview: (field: FolderListField, width: number | null) => void;
}) {
  const t = useTranslation();
  const [dragging, setDragging] = useState(false);
  const label = folderListFieldLabel(field, t);

  const handleMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const rectWidth = event.currentTarget.parentElement?.getBoundingClientRect().width ?? 0;
    const startWidth = rectWidth > 0 ? rectWidth : defaultFolderListColumnWidth(field).min;
    const startX = event.clientX;
    let latestWidth = clampWidth(startWidth);
    setDragging(true);
    const onMove = (moveEvent: MouseEvent) => {
      latestWidth = clampWidth(startWidth + (moveEvent.clientX - startX));
      onPreview(field, latestWidth);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setDragging(false);
      onPreview(field, null);
      onCommit(field, latestWidth);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      aria-label={t('desktop.folderList.table.resizeColumn', { field: label })}
      aria-orientation="vertical"
      className="group/resize absolute top-1 right-0 bottom-1 z-local-control -mr-1 flex w-2.5 cursor-col-resize select-none items-center justify-center"
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => { event.stopPropagation(); onCommit(field, null); }}
      onMouseDown={handleMouseDown}
      role="separator"
      title={t('desktop.folderList.table.resizeColumnHint')}
    >
      <span
        className={`h-full w-[2px] rounded-full transition-colors ${
          dragging ? 'bg-[rgb(var(--role-accent-rgb))]' : 'bg-transparent group-hover/resize:bg-[rgb(var(--role-accent-rgb)/0.65)]'
        }`}
      />
    </div>
  );
}
