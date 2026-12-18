import { useState } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton } from '../../../shared/ui';

import type { FeedWebPage } from './feedSubscriptionActions';

const PREVIEW_ENTRIES = 8;

/** Shows what a page without a feed would be followed by, before subscribing. */
export function FeedWebListPreview({ busy, onCancel, onSubscribe, page }: {
  busy: boolean;
  onCancel: () => void;
  onSubscribe: (shape: string) => void;
  page: FeedWebPage;
}) {
  const { t } = useLocalization();
  const [picked, setPicked] = useState(0);
  const list = page.lists[picked]!;
  return (
    <section className="mb-3 rounded-lg border border-foreground/[0.1] bg-foreground/[0.025] px-3 py-2 text-ui-sm" data-feed-web-list>
      <p className="text-foreground/60">{t('desktop.feed.webList.notice')}</p>
      {page.lists.length > 1 ? (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {page.lists.map((option, index) => (
            <AppButton
              aria-pressed={index === picked}
              key={option.shape}
              onClick={() => setPicked(index)}
              size="sm"
              variant={index === picked ? 'emphasis' : 'ghost'}
            >
              {t('desktop.feed.webList.option', { count: option.entries.length, index: index + 1 })}
            </AppButton>
          ))}
        </div>
      ) : null}
      <ul className="mt-1.5">
        {list.entries.slice(0, PREVIEW_ENTRIES).map((entry) => (
          <li className="truncate py-0.5" key={entry.url} title={entry.url}>{entry.title}</li>
        ))}
      </ul>
      <div className="mt-2 flex justify-end gap-1.5">
        <AppButton onClick={onCancel} size="sm" variant="ghost">{t('desktop.feed.webList.cancel')}</AppButton>
        <AppButton disabled={busy} onClick={() => onSubscribe(list.shape)} size="sm" variant="emphasis">{t('desktop.feed.webList.subscribe')}</AppButton>
      </div>
    </section>
  );
}
