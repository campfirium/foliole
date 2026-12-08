import { Bookmark, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { buildRemoteImageRenderUrl } from '../../../../lib/platform/remoteImageProtocolUrl';
import { projectMarkdownDisplayText } from '../../../features/nodes/model/nodeListLabelProjection';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppInput } from '../../../shared/ui';

/** Compact date label for the Feed post list: M-D in the current year, YYYY-MM-DD otherwise. */
export function feedListDateLabel(item: Pick<FeedItemSummary, 'fetchedAt' | 'publishedAt'>) {
  const date = new Date(item.publishedAt ?? item.fetchedAt);
  if (Number.isNaN(date.getTime())) return '';
  const iso = date.toISOString().slice(0, 10);
  return date.getUTCFullYear() === new Date().getUTCFullYear() ? iso.slice(5) : iso;
}

function FeedPostThumbnail({ imageUrl }: { imageUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!imageUrl || failed) return null;
  const src = buildRemoteImageRenderUrl({ nodeId: null, persist: false, sourceUrl: imageUrl });
  return (
    <img
      alt=""
      aria-hidden="true"
      className="mt-0.5 size-11 shrink-0 rounded-md border border-foreground/[0.06] object-cover"
      decoding="async"
      loading="lazy"
      onError={() => setFailed(true)}
      src={src}
    />
  );
}

const POST_TITLE_CLASS_NAME = '[font-size:var(--navigation-title-font-size)] [line-height:var(--navigation-title-line-height)]';
const POST_META_CLASS_NAME = '[font-size:var(--navigation-meta-font-size)] [line-height:var(--navigation-meta-line-height)]';

function FeedPostRow({ active, item, onSelect, showSource }: {
  active: boolean;
  item: FeedItemSummary;
  onSelect: (itemId: string) => void;
  showSource: boolean;
}) {
  const summary = item.summary ? projectMarkdownDisplayText(item.summary).trim() : '';
  const dateLabel = feedListDateLabel(item);
  const unread = !item.isRead;
  return (
    <li
      className="relative list-none [&+li]:before:pointer-events-none [&+li]:before:absolute [&+li]:before:inset-x-3 [&+li]:before:top-0 [&+li]:before:h-px [&+li]:before:bg-[var(--app-divider-subtle)] [&[data-active=true]]:before:opacity-0 [&[data-active=true]+li]:before:opacity-0 hover:before:opacity-0 hover:[&+li]:before:opacity-0"
      data-active={active ? 'true' : undefined}
      data-feed-read={item.isRead ? 'true' : 'false'}
    >
      <button
        aria-current={active ? 'true' : undefined}
        className={`flex w-full items-start gap-2.5 rounded-[7px] px-3 py-3 text-left transition-colors ${
          active ? 'bg-[rgb(var(--role-ink-rgb)/0.08)]' : 'hover:bg-[var(--app-control-bg-hover-color)]'
        }`}
        data-testid={`feed-post-row-${item.id}`}
        onClick={() => onSelect(item.id)}
        type="button"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className={`line-clamp-2 font-medium ${POST_TITLE_CLASS_NAME} ${unread || active ? 'text-foreground' : 'text-foreground/75'}`}>
            {item.title}
          </span>
          {summary ? <span className={`line-clamp-2 text-foreground/60 ${POST_META_CLASS_NAME}`}>{summary}</span> : null}
          <div className={`flex items-center gap-1.5 text-foreground/48 ${POST_META_CLASS_NAME}`}>
            {unread ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[var(--role-accent)]" data-testid="feed-unread-dot" /> : null}
            {showSource && item.siteName ? <span className="min-w-0 truncate">{item.siteName}</span> : null}
            {item.libraryState === 'saved' ? (
              <Bookmark aria-hidden="true" className="shrink-0 fill-current text-[var(--role-accent)]" size={11} strokeWidth={1.8} />
            ) : null}
            {dateLabel ? <span className="ml-auto shrink-0 tabular-nums">{dateLabel}</span> : null}
          </div>
        </div>
        <FeedPostThumbnail imageUrl={item.imageUrl} />
      </button>
    </li>
  );
}

/** Feed post list: title first, then the opening, then source and date; a single subscription leaves out its own name. */
export function FeedItemList({ activeId, items, onSelect, showSource = true }: {
  activeId: string | null;
  items: FeedItemSummary[];
  onSelect: (itemId: string) => void;
  showSource?: boolean;
}) {
  const { t } = useLocalization();
  return (
    <div className="app-scrollbar workspace-region-main-topic flex min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1.5 pb-4 pt-0.5" data-testid="feed-item-list">
      <section aria-label={t('desktop.feed.title')} className="flex w-full flex-1 flex-col">
        <ul className="m-0 p-0">
          {items.map((item) => (
            <FeedPostRow active={item.id === activeId} item={item} key={item.id} onSelect={onSelect} showSource={showSource} />
          ))}
        </ul>
        {items.length === 0 ? <p className="px-3 pt-4 text-ui-sm text-foreground/50" role="status">{t('desktop.feed.empty')}</p> : null}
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
