import { useTranslation } from '../localization/LocalizationProvider';

export function FeedbackErrorSummaryToggle(props: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const t = useTranslation();
  return (
    <button
      aria-checked={props.checked}
      className="flex min-w-0 shrink cursor-pointer items-center gap-1.5 bg-transparent p-0 text-left font-shellless-ui text-[0.71875rem] leading-snug text-shellless-muted transition-colors hover:text-shellless-fg"
      onClick={() => props.onCheckedChange(!props.checked)}
      role="switch"
      type="button"
    >
      <span
        aria-hidden
        className={`size-[7px] shrink-0 rounded-full border ${props.checked ? 'border-current bg-current' : 'border-current bg-transparent'}`}
      />
      <span className="min-w-0 truncate">{t('feedback.errorSummary.label')}</span>
    </button>
  );
}
