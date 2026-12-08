import { AlertCircle, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import type { FeedItemFilter, FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppInput, SettingsSegmentedControl } from '../../../shared/ui';

import { formatFeedDate } from './FeedArticleReader';

const FILTERS: FeedItemFilter[] = ['unread', 'all', 'saved', 'ignored'];

export function FeedFilterControl({ onChange, value }: { onChange: (value: FeedItemFilter) => void; value: FeedItemFilter }) {
  const { t } = useLocalization();
  return (
    <SettingsSegmentedControl
      ariaLabel={t('desktop.feed.filter.label')}
      onChange={(next) => onChange(next as FeedItemFilter)}
      options={FILTERS.map((filter) => ({ label: t(`desktop.feed.filter.${filter}`), value: filter }))}
      value={value}
    />
  );
}

/** `error`: the subscription's last fetch failed; it is marked and the reason shows on hover. */
export function FeedSourceButton({ active, count, error = null, label, note, onClick, warning }: {
  active: boolean;
  count: number;
  error?: string | null;
  label: string;
  /** Hover text when nothing is wrong, e.g. which computer fetches the subscription. */
  note?: string;
  onClick: () => void;
  /** A problem that is not a failed fetch, e.g. the fetching computer has left. */
  warning?: string | null;
}) {
  const { t } = useLocalization();
  const problem = error ? t('desktop.feed.sourceFailing', { message: error }) : warning ?? null;
  return (
    <button
      aria-current={active ? 'true' : undefined}
      data-feed-failing={problem ? 'true' : undefined}
      title={problem ?? note}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-ui-md hover:bg-foreground/[0.04] data-[active=true]:bg-foreground/[0.07]"
      data-active={active}
      onClick={onClick}
      type="button"
    >
      <span className={`min-w-0 flex-1 truncate ${problem ? 'text-destructive' : ''}`}>{label}</span>
      {problem ? <AlertCircle aria-label={error ? t('desktop.feed.sourceFailingShort') : problem} className="shrink-0 text-destructive" size={13} strokeWidth={1.8} /> : null}
      {count > 0 ? <span className="text-ui-xs tabular-nums text-foreground/50">{count}</span> : null}
    </button>
  );
}

export function FeedItemList({ activeId, items, onSelect }: {
  activeId: string | null;
  items: FeedItemSummary[];
  onSelect: (itemId: string) => void;
}) {
  const { locale, t } = useLocalization();
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" data-testid="feed-item-list">
      {items.map((item) => (
        <FeedListItem active={item.id === activeId} item={item} key={item.id} locale={locale} onSelect={() => onSelect(item.id)} />
      ))}
      {items.length === 0 ? <li className="px-2 pt-4 text-ui-sm text-foreground/50" role="status">{t('desktop.feed.empty')}</li> : null}
    </ul>
  );
}

function FeedListItem({ active, item, locale, onSelect }: { active: boolean; item: FeedItemSummary; locale: string; onSelect: () => void }) {
  return (
    <li>
      <button
        aria-current={active ? 'true' : undefined}
        className="flex w-full flex-col gap-0.5 rounded-md px-2 py-2 text-left hover:bg-foreground/[0.04] data-[active=true]:bg-foreground/[0.07]"
        data-active={active}
        data-feed-item={item.id}
        data-read={item.isRead}
        onClick={onSelect}
        type="button"
      >
        <span className="truncate text-ui-xs text-foreground/50">
          {[item.siteName, formatFeedDate(item.publishedAt ?? item.fetchedAt, locale)].filter(Boolean).join(' · ')}
        </span>
        <span className={`line-clamp-2 text-ui-md ${item.isRead ? 'text-foreground/55' : 'font-medium text-foreground'}`}>{item.title}</span>
        {item.summary ? <span className="line-clamp-2 text-ui-sm text-foreground/50">{item.summary}</span> : null}
      </button>
    </li>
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
