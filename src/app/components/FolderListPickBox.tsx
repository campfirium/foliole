import { useTranslation } from '../../shared/localization/LocalizationProvider';

function CheckboxGlyph({ checked, indeterminate }: { checked: boolean; indeterminate?: boolean }) {
  if (indeterminate) {
    return (
      <svg aria-hidden="true" className="h-2.5 w-2.5" viewBox="0 0 12 12">
        <path d="M2.5 6h7" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
      </svg>
    );
  }
  if (checked) {
    return (
      <svg aria-hidden="true" className="h-2.5 w-2.5" viewBox="0 0 12 12">
        <path d="M2.4 6.2 4.8 8.6 9.6 3.5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
      </svg>
    );
  }
  return null;
}

function boxClass(active: boolean) {
  return active
    ? 'border-[rgb(var(--role-accent-rgb))] bg-[rgb(var(--role-accent-rgb))] text-white'
    : 'border-foreground/28 bg-[var(--role-content-bg)] text-transparent hover:border-foreground/55';
}

/** Crisp Foliole-native item checkbox aligned in the left gutter (or card corner). */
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
    <button
      aria-checked={picked}
      aria-label={t('desktop.folderList.pick.one', { title })}
      className={`absolute z-local-control inline-flex h-[15px] w-[15px] cursor-pointer items-center justify-center rounded-[4px] border transition-all ${boxClass(picked)} ${visibility} ${className}`}
      onClick={(event) => {
        event.stopPropagation();
        onPick(event.shiftKey);
      }}
      role="checkbox"
      type="button"
    >
      <CheckboxGlyph checked={picked} />
    </button>
  );
}

/** Unified tri-state select-all checkbox anchored in the same left column as row checkboxes, above navigation overlays. */
export function FolderListSelectAllBox({ allPicked, className = '', disabled = false, onToggle, somePicked, subtle = false }: {
  allPicked: boolean;
  className?: string;
  disabled?: boolean;
  onToggle: () => void;
  somePicked: boolean;
  subtle?: boolean;
}) {
  const t = useTranslation();
  const active = allPicked || somePicked;
  const label = allPicked ? t('desktop.folderList.pick.clear') : t('desktop.folderList.pick.all');
  return (
    <button
      aria-checked={somePicked ? 'mixed' : allPicked}
      aria-label={label}
      className={`z-floating inline-flex h-[15px] w-[15px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] border transition-all disabled:cursor-default disabled:opacity-30 ${boxClass(active)} ${
        subtle && !active ? 'opacity-45 hover:opacity-100 focus-visible:opacity-100' : 'opacity-100'
      } ${className}`}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      role="checkbox"
      title={label}
      type="button"
    >
      <CheckboxGlyph checked={allPicked} indeterminate={somePicked} />
    </button>
  );
}
