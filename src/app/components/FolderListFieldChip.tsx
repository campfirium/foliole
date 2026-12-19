import { useState, type DragEvent } from 'react';

import type { FolderListField, FolderListFieldPart, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { patchFolderListLines, withoutFolderListField } from '../../features/nodes/model/folderListViewEdits';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger } from '../../shared/ui';

import { folderListFieldLabel } from './folderListFieldLabels';
import { FolderListFieldDetailPanel } from './FolderListFieldPopover';
import { FolderListImagePlaceholderIcon, FolderListSlidersIcon } from './FolderListViewIcons';

const ICON_BASE = 'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-sm text-foreground/52 hover:bg-[rgb(var(--role-ink-rgb)/0.08)] hover:text-foreground';

function ChipHoverActions({ compact, fullWidth, label, look, menuOpen, onChange, part, setMenuOpen }: {
  compact: boolean;
  fullWidth: boolean;
  label: string;
  look: FolderListViewLook;
  menuOpen: boolean;
  onChange: (patch: Partial<FolderListViewLook>) => void;
  part: FolderListFieldPart;
  setMenuOpen: (open: boolean) => void;
}) {
  const t = useTranslation();
  const iconButtonClass = `${ICON_BASE} ${compact ? 'h-4 w-4' : 'h-5 w-5'}`;
  const alignRight = !fullWidth && part.align === 'right';
  const revealClass = menuOpen
    ? 'opacity-100 pointer-events-auto'
    : 'opacity-0 pointer-events-none group-hover/chip:opacity-100 group-hover/chip:pointer-events-auto group-focus-within/chip:opacity-100 group-focus-within/chip:pointer-events-auto';
  const placement = fullWidth
    ? 'right-0.5 top-1/2 -translate-y-1/2 rounded-sm px-0.5'
    : alignRight
      ? 'right-full top-0 -mr-0.5 h-full rounded-l-sm pl-1 pr-0.5'
      : 'left-full top-0 -ml-0.5 h-full rounded-r-sm pl-0.5 pr-1';
  return (
    <span className={`absolute z-local-raised inline-flex items-center gap-0.5 bg-[color-mix(in_srgb,var(--role-content-bg)_87%,rgb(var(--role-ink-rgb)))] transition-opacity duration-100 ${placement} ${revealClass}`}>
      <AppDropdownMenu onOpenChange={setMenuOpen} open={menuOpen}>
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

/**
 * The single atomic field block shared across List, Cards, and Table editing.
 * Resting chips show only the field name; sliders and remove reveal on hover, focus, or while open.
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
  const [menuOpen, setMenuOpen] = useState(false);
  const label = folderListFieldLabel(part.field, t);

  return (
    <span
      className={`group/chip relative inline-flex max-w-full cursor-grab select-none items-center rounded-sm bg-[rgb(var(--role-ink-rgb)/0.08)] px-2 text-foreground transition-colors hover:bg-[rgb(var(--role-ink-rgb)/0.13)] ${
        compact ? 'text-[12px] leading-6' : 'text-[12.5px] leading-6'
      } ${fullWidth ? 'w-full' : ''}`}
      data-field={draggable ? part.field : undefined}
      draggable={draggable}
      onDragEnd={draggable ? onDragEnd : undefined}
      onDragStart={draggable ? (event) => {
        event.stopPropagation();
        event.dataTransfer.setData('text/plain', part.field);
        onDragStart?.(part.field, event);
      } : undefined}
    >
      {part.field === 'image' ? <span className="mr-1 text-foreground/52"><FolderListImagePlaceholderIcon /></span> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <ChipHoverActions
        compact={compact} fullWidth={fullWidth} label={label} look={look}
        menuOpen={menuOpen} onChange={onChange} part={part} setMenuOpen={setMenuOpen}
      />
    </span>
  );
}
