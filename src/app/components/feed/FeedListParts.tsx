import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import { getNodeListRowSpacing } from '../../../features/nodes/components/nodeListRowSpacingSettings';
import { NodeTreeRow } from '../../../features/nodes/components/NodeTreeRow';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppInput } from '../../../shared/ui';

import { formatFeedDate } from './FeedArticleReader';

/** The posts in the list column, drawn with the library's own tree rows: read posts fade like dismissed Topics. */
export function FeedItemList({ activeId, items, onSelect }: {
  activeId: string | null;
  items: FeedItemSummary[];
  onSelect: (itemId: string) => void;
}) {
  const { locale, t } = useLocalization();
  const rowSpacing = getNodeListRowSpacing();
  return (
    <div className="app-scrollbar workspace-region-main-topic min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 pt-2" data-testid="feed-item-list">
      <section aria-label={t('desktop.feed.title')} role="tree">
        {items.map((item) => (
          <NodeTreeRow
            depth={0}
            hasChildren={false}
            isActive={item.id === activeId}
            isCollapsed={false}
            isMuted={item.isRead}
            isSelected={item.id === activeId}
            key={item.id}
            label={item.title}
            labelTooltipText={[item.siteName, formatFeedDate(item.publishedAt ?? item.fetchedAt, locale)].filter(Boolean).join(' · ')}
            nodeId={item.id}
            onSelect={() => onSelect(item.id)}
            onToggleCollapse={() => undefined}
            rowSpacing={rowSpacing}
            showIcon={false}
            showLeafChevronPlaceholder={false}
          />
        ))}
      </section>
      {items.length === 0 ? <p className="px-2 pt-4 text-ui-sm text-foreground/50" role="status">{t('desktop.feed.empty')}</p> : null}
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
