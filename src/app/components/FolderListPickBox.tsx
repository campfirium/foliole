import { useTranslation } from '../../shared/localization/LocalizationProvider';

/** The checkbox shown in the left margin while picking, so the text beside it never moves. */
export function FolderListPickBox({ className, onPick, picked, title }: {
  className: string;
  onPick: ((range: boolean) => void) | undefined;
  picked: boolean;
  title: string;
}) {
  const t = useTranslation();
  if (!onPick) return null;
  return (
    <input
      aria-label={t('desktop.folderList.pick.one', { title })}
      checked={picked}
      className={`absolute z-local-control m-0 h-3.5 w-3.5 accent-[rgb(var(--role-accent-rgb))] ${className}`}
      onChange={() => undefined}
      onClick={(event) => {
        event.stopPropagation();
        onPick(event.shiftKey);
      }}
      type="checkbox"
    />
  );
}
