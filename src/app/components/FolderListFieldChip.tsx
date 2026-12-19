import type { DragEvent } from 'react';

import type { FolderListField, FolderListFieldPart, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { patchFolderListLines, withoutFolderListField } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger } from '../../shared/ui';

import { folderListFieldLabel } from './folderListFieldLabels';
import { FolderListFieldDetailPanel } from './FolderListFieldPopover';
import { FolderListImagePlaceholderIcon, FolderListSlidersIcon } from './FolderListViewIcons';

const ICON_BASE = 'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-sm text-foreground/48 hover:bg-[rgb(var(--role-ink-rgb)/0.08)] hover:text-foreground';

/**
 * The single atomic field block shared across List, Cards, and Table editing:
 * `[Field label | sliders | remove]`, styled with Foliole's flat ink-tint surface.
 */
export function FolderListFieldChip({ compact = false, draggable = true, fullWidth = false, look, onChange, onDragEnd, onDragStart, part }: {
  compact?: boolean;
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
  const iconButtonClass = `${ICON_BASE} ${compact ? 'h-4 w-4' : 'h-5 w-5'}`;
  return (
    <span
      className={`inline-flex max-w-full cursor-grab select-none items-center rounded-sm bg-[rgb(var(--role-ink-rgb)/0.08)] text-foreground transition-colors hover:bg-[rgb(var(--role-ink-rgb)/0.13)] ${
        compact ? 'gap-0 pl-1.5 pr-0.5 text-[12px] leading-6' : 'gap-0.5 pl-2 pr-0.5 text-[12.5px] leading-6'
      } ${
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
            className={iconButtonClass}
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
        className={`${iconButtonClass} text-[11px]`}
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
