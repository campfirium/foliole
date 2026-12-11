import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';

export function CompanionFeedPageFrame(props: { actions?: ReactNode; children: ReactNode; onBack(): void; title: string | null }) {
  const t = useTranslation();
  return <section className="fixed inset-0 z-surface-raised flex flex-col bg-companion-base"
    data-testid="companion-feed" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
    <header className="grid min-h-12 shrink-0 grid-cols-[1fr_minmax(0,auto)_1fr] items-center px-2">
      <button type="button" aria-label={t('companion.back')} onClick={props.onBack}
        className="flex h-11 w-11 items-center justify-center text-foreground/80">
        <ChevronLeft className="h-5 w-5" />
      </button>
      <h1 className="truncate text-center text-[16px] font-normal text-foreground">{props.title ?? t('desktop.feed.title')}</h1>
      <div className="flex justify-end">{props.actions}</div>
    </header>
    {/* The bottom navigation stays over the page, as on every directory page. */}
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-24">{props.children}</div>
  </section>;
}
