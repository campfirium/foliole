import { useTranslation } from '../shared/localization/LocalizationProvider';

/** Confirms dismissing a whole book or article; the sheet title names it. */
export function CompanionEntireTopicDismissForm(props: { disabled: boolean; onSubmit(): void }) {
  const t = useTranslation();
  return <div className="space-y-4">
    <p className="text-sm">{t('companion.workspace.dismissEntireTopicDescription')}</p>
    <button className="min-h-11 w-full rounded bg-companion-subtle px-3 text-sm disabled:opacity-40" type="button"
      disabled={props.disabled} onClick={props.onSubmit}>{t('companion.workspace.dismissEntireTopic')}</button>
  </div>;
}
