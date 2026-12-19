import { useState } from 'react';

import { FOLDER_LIST_FIELDS, type FolderListField } from '../../../lib/platform/folderListViewLook';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { folderListFieldLabel } from './folderListFieldLabels';

const LESS_USED = new Set<FolderListField>(['lastHandled', 'nextAt', 'priority', 'reads']);

/** Offers all unused fields including image; less common scheduling fields stay behind "More". */
export function FolderListAddField({ label, onAdd, used }: {
  label?: string;
  onAdd: (field: FolderListField) => void;
  used: readonly FolderListField[];
}) {
  const t = useTranslation();
  const [showsMore, setShowsMore] = useState(false);
  const available = FOLDER_LIST_FIELDS.filter((field) => !used.includes(field));
  const main = available.filter((field) => !LESS_USED.has(field));
  const more = available.filter((field) => LESS_USED.has(field));
  return (
    <AppDropdownMenu onOpenChange={(open) => { if (!open) setShowsMore(false); }}>
      <AppDropdownMenuTrigger asChild>
        <AppButton className="shrink-0 whitespace-nowrap px-2 text-[rgb(var(--role-accent-rgb))]" disabled={available.length === 0} size="sm" variant="ghost">
          + {label ?? t('desktop.folderList.field.add')}
        </AppButton>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="start" sideOffset={4}>
        {(showsMore ? more : main).map((field) => (
          <AppDropdownMenuItem key={field} onSelect={() => onAdd(field)}>
            {folderListFieldLabel(field, t)}
          </AppDropdownMenuItem>
        ))}
        {!showsMore && more.length > 0 ? (
          <>
            {main.length > 0 ? <AppDropdownMenuSeparator /> : null}
            <AppDropdownMenuItem
              className="justify-between"
              onSelect={(event) => {
                event.preventDefault();
                setShowsMore(true);
              }}
            >
              {t('desktop.folderList.field.more')}<span aria-hidden="true">›</span>
            </AppDropdownMenuItem>
          </>
        ) : null}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
