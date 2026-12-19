import { useEffect, useRef } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';

/** Row or card checkbox: subtle on hover at rest, always visible once checked or while multi-selecting. */
export function FolderListPickBox({ className, hasAnyPicked = false, onPick, picked, title }: {
  className: string;
  hasAnyPicked?: boolean;
  onPick: ((range: boolean) => void) | undefined;
  picked: boolean;
  title: string;
}) {
  const t = useTranslation();
  if (!onPick) return null;
  const visibility = picked || hasAnyPicked
    ? 'opacity-100'
    : 'opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100';
  return (
    <input
      aria-label={t('desktop.folderList.pick.one', { title })}
      checked={picked}
      className={`absolute z-local-control m-0 h-3.5 w-3.5 cursor-pointer accent-[rgb(var(--role-accent-rgb))] transition-opacity ${visibility} ${className}`}
      onChange={() => undefined}
      onClick={(event) => {
        event.stopPropagation();
        onPick(event.shiftKey);
      }}
      type="checkbox"
    />
  );
}

/** Unified select-all / indeterminate / clear checkbox placed before the folder title and in the bulk header. */
export function FolderListSelectAllBox({ allPicked, disabled = false, onToggle, somePicked, subtle = false }: {
  allPicked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  somePicked: boolean;
  subtle?: boolean;
}) {
  const t = useTranslation();
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = somePicked;
  }, [somePicked]);
  const label = allPicked ? t('desktop.folderList.pick.clear') : t('desktop.folderList.pick.all');
  return (
    <input
      aria-label={label}
      checked={allPicked}
      className={`m-0 mr-1.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[rgb(var(--role-accent-rgb))] transition-opacity ${
        subtle && !allPicked && !somePicked ? 'opacity-35 hover:opacity-100 focus-visible:opacity-100' : 'opacity-100'
      }`}
      disabled={disabled}
      onChange={onToggle}
      ref={ref}
      title={label}
      type="checkbox"
    />
  );
}
