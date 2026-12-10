import { Search } from 'lucide-react';

import { useTranslation } from '../shared/localization/LocalizationProvider';

/** Single-underline search entry placed at the top of Directory or Browse root lists. */
export function CompanionInlineSearchTrigger(props: {
  onOpen(): void;
  testId: string;
}) {
  const t = useTranslation();
  const label = t('companion.tabs.search');
  return (
    <div className="pb-3">
      <button
        type="button"
        aria-label={label}
        className="flex min-h-11 w-full items-center gap-2 border-b border-companion-divider bg-transparent text-left text-[15px] text-companion-text-tertiary transition-colors hover:border-companion-text-secondary focus:outline-none focus-visible:border-companion-accent"
        data-testid={props.testId}
        onClick={props.onOpen}
      >
        <Search aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="truncate">{label}</span>
      </button>
    </div>
  );
}
