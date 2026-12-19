import type { DragEvent } from 'react';

import type { FolderListField, FolderListFieldPart, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { patchFolderListLines, withoutFolderListField } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger } from '../../shared/ui';

import { folderListFieldLabel } from './folderListFieldLabels';
import { FolderListFieldDetailPanel } from './FolderListFieldPopover';
import { FolderListImagePlaceholderIcon, FolderListSlidersIcon } from './FolderListViewIcons';

/**
 * The single atomic field block shared across List, Cards, and Table editing:
 * `[Field label | sliders | remove]`, styled with Foliole's flat ink-tint surface.
 */
export function FolderListFieldChip({ draggable = true, fullWidth = false, look, onChange, onDragEnd, onDragStart, part }: {
  draggable?: boolean;
  fullWidth?: boolean;
  look: FolderListViewLook;
  onChange: (patch: Partial<FolderListViewLook>) => void;
  onDragEnd?: () => void;
  onDragStart?: (field: FolderListField, event: DragEvent<HTMLSpanElement>) => void;
  part: FolderListFieldPart;
}) {
  const t = useTranslation();
  const label = folderListFieldLabel(part.field, t);
  return (
    <span
      className={`inline-flex max-w-full cursor-grab select-none items-center gap-0.5 rounded-sm bg-[rgb(var(--role-ink-rgb)/0.08)] pl-2 pr-0.5 text-[12.5px] leading-6 text-foreground transition-colors hover:bg-[rgb(var(--role-ink-rgb)/0.13)] ${
        fullWidth ? 'w-full' : ''
      }`}
      data-field={draggable ? part.field : undefined}
      draggable={draggable}
      onDragEnd={draggable ? onDragEnd : undefined}
      onDragStart={draggable ? (event) => {
        event.stopPropagation();
        event.dataTransfer.setData('text/plain', part.field);
        onDragStart?.(part.field, event);
      } : undefined}
    >
      {part.field === 'image' ? <span className="mr-0.5 text-foreground/52"><FolderListImagePlaceholderIcon /></span> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <AppDropdownMenu>
        <AppDropdownMenuTrigger asChild>
          <button
            aria-label={t('desktop.folderList.field.configure', { label })}
            className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-foreground/48 hover:bg-[rgb(var(--role-ink-rgb)/0.08)] hover:text-foreground"
            onClick={(event) => event.stopPropagation()}
            type="button"
          >
            <FolderListSlidersIcon />
          </button>
        </AppDropdownMenuTrigger>
        <AppDropdownMenuContent align="start" className="min-w-[236px] max-w-[290px]" sideOffset={6}>
          <FolderListFieldDetailPanel look={look} onChange={onChange} part={part} />
        </AppDropdownMenuContent>
      </AppDropdownMenu>
      <button
        aria-label={t('desktop.folderList.field.remove', { label })}
        className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-[11px] text-foreground/48 hover:bg-[rgb(var(--role-ink-rgb)/0.08)] hover:text-foreground"
        onClick={(event) => {
          event.stopPropagation();
          onChange(patchFolderListLines(withoutFolderListField(look.lines, part.field)));
        }}
        type="button"
      >
        ✕
      </button>
    </span>
  );
}
