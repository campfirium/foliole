import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { projectMarkdownDisplayText } from '../../../features/nodes/model/nodeListLabelProjection';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppInput } from '../../../shared/ui';
import { FolderListTextItem } from '../FolderListItemRow';

/** Same date label as the library's content list. */
export function feedListDateLabel(item: Pick<FeedItemSummary, 'fetchedAt' | 'publishedAt'>) {
  const date = new Date(item.publishedAt ?? item.fetchedAt);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/** The posts in the list column, drawn with the library's content list rows: title, date, opening, source. */
export function FeedItemList({ activeId, items, onSelect }: {
  activeId: string | null;
  items: FeedItemSummary[];
  onSelect: (itemId: string) => void;
}) {
  const { t } = useLocalization();
  return (
    <div className="app-scrollbar workspace-region-main-topic flex min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-4 pt-1" data-testid="feed-item-list">
      <section aria-label={t('desktop.feed.title')} className="flex w-full flex-1 flex-col">
        <ul className="m-0 p-0">
          {items.map((item) => (
            <FolderListTextItem
              active={item.id === activeId}
              ariaLabel={item.title}
              author={item.siteName}
              dateLabel={feedListDateLabel(item)}
              key={item.id}
              nodeId={item.id}
              onClick={() => onSelect(item.id)}
              summary={item.summary ? projectMarkdownDisplayText(item.summary) : ''}
              title={item.title}
            />
          ))}
        </ul>
        {items.length === 0 ? <p className="pt-4 text-ui-sm text-foreground/50" role="status">{t('desktop.feed.empty')}</p> : null}
      </section>
    </div>
  );
}

export function FeedAddSubscriptionForm({ busy, onSubmit }: { busy: boolean; onSubmit: (url: string, allowPrivateNetwork: boolean) => void }) {
  const { t } = useLocalization();
  const [url, setUrl] = useState('');
  const [allowPrivateNetwork, setAllowPrivateNetwork] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy && url.trim()) onSubmit(url, allowPrivateNetwork);
  };
  return (
    <form className="flex flex-col gap-1.5 px-3 pb-2" onSubmit={submit}>
      <div className="flex items-center gap-1">
        <AppInput aria-label={t('desktop.feed.urlLabel')} autoFocus className="flex-1" disabled={busy} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com/feed" value={url} />
        <AppIconButton disabled={busy || !url.trim()} icon={<Plus aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.addSubmit')} type="submit" />
      </div>
      <label className="flex items-center gap-2 px-1 text-ui-xs text-foreground/60">
        <input checked={allowPrivateNetwork} onChange={(event) => setAllowPrivateNetwork(event.target.checked)} type="checkbox" />
        {t('desktop.feed.allowLocal')}
      </label>
    </form>
  );
}
