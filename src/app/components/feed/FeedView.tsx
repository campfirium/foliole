import { CheckCheck, Plus, RefreshCw, Rss, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppInput } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage, useFeedArticle, useFeedArticleCommands } from './feedArticleActions';
import { FeedArticleReader } from './FeedArticleReader';
import { FeedAddSubscriptionForm, FeedFilterControl, FeedItemList, FeedSourceButton } from './FeedListParts';
import { useFeedSelectionAnnotation } from './feedSelectionAnnotation';
import { handleFeedViewShortcut } from './feedViewShortcuts';
import { closeFeedView, sumFeedUnreadCounts, useFeedUnreadCounts } from './feedViewStore';
import { useFeedViewModel } from './useFeedViewModel';

type FeedViewModel = ReturnType<typeof useFeedViewModel>;
type FeedArticleCommands = ReturnType<typeof useFeedArticleCommands>;

/** The Feed view: subscriptions, the post list and the reader, for working through unread posts. */
export function FeedView({ onOpenNode }: { onOpenNode: (nodeId: string) => void }) {
  const { t } = useLocalization();
  const model = useFeedViewModel(t);
  const openNode = useCallback((nodeId: string) => {
    closeFeedView();
    onOpenNode(nodeId);
  }, [onOpenNode]);
  const commands = useFeedArticleCommands(t, openNode);
  const current = useFeedArticle(model.currentId);
  const searchRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<EditorAdapter | null>(null);
  useFeedSelectionAnnotation({
    adapterRef: readerRef,
    item: current,
    onFailed: (error) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })),
    onOpenNode: openNode
  });
  useFeedViewShortcuts(model, commands, current, searchRef);

  return (
    <section aria-label={t('desktop.feed.title')} className="grid h-full min-h-0 grid-cols-[220px_340px_minmax(0,1fr)] bg-[var(--role-content-bg)]" data-testid="feed-view">
      <FeedSubscriptionColumn model={model} />
      <div className="flex min-h-0 flex-col border-r border-foreground/[0.06]">
        <div className="flex flex-col gap-2 px-3 pb-2 pt-2">
          <div className="flex items-center gap-1">
            <AppInput
              aria-label={t('desktop.feed.search')}
              className="flex-1"
              onChange={(event) => model.setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') event.currentTarget.blur();
              }}
              placeholder={t('desktop.feed.search')}
              ref={searchRef}
              type="search"
              value={model.query}
            />
            <AppIconButton icon={<CheckCheck aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.markAllRead')} onClick={() => void model.markAllRead()} />
          </div>
          <FeedFilterControl onChange={model.setFilter} value={model.filter} />
        </div>
        <FeedItemList activeId={model.currentId} items={model.items} onSelect={model.select} />
      </div>
      <div className="min-h-0 min-w-0">
        {current ? (
          <FeedArticleReader
            item={current}
            onEditorReady={(adapter) => { readerRef.current = adapter; }}
            onOpenOriginal={() => commands.openOriginal(current)}
            onSave={() => void commands.save(current)}
            onToggleIgnored={() => current.isIgnored ? void commands.setFlag('ignored', current.id, false) : void model.ignoreCurrent()}
            onToggleRead={() => void commands.setFlag('read', current.id, !current.isRead)}
          />
        ) : (
          <p className="flex h-full items-center justify-center text-ui-sm text-foreground/45">{t('desktop.feed.selectPost')}</p>
        )}
      </div>
    </section>
  );
}

function useFeedViewShortcuts(
  model: FeedViewModel,
  commands: FeedArticleCommands,
  current: FeedItemWithLibraryMatch | null,
  searchRef: RefObject<HTMLInputElement | null>
) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleFeedViewShortcut(event, {
      focusSearch: () => searchRef.current?.focus(),
      ignore: () => void model.ignoreCurrent(),
      markAllRead: () => void model.markAllRead(),
      next: () => model.step(1),
      openOriginal: () => current && commands.openOriginal(current),
      previous: () => model.step(-1),
      save: () => current && void commands.save(current),
      toggleRead: () => current && void commands.setFlag('read', current.id, !current.isRead)
    });
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [commands, current, model, searchRef]);
}

function FeedSubscriptionColumn({ model }: { model: FeedViewModel }) {
  const { t } = useLocalization();
  const counts = useFeedUnreadCounts();
  const [adding, setAdding] = useState(false);
  return (
    <nav aria-label={t('desktop.feed.subscriptions')} className="flex min-h-0 flex-col border-r border-foreground/[0.06]">
      <header className="flex min-h-[var(--workspace-top-toolbar-height)] items-center gap-1 px-3">
        <Rss aria-hidden="true" className="text-foreground/60" size={15} strokeWidth={1.8} />
        <h2 className="flex-1 text-ui-md font-medium">{t('desktop.feed.title')}</h2>
        <AppIconButton icon={<Plus aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.add')} onClick={() => setAdding((value) => !value)} />
        <AppIconButton disabled={model.busy} icon={<RefreshCw aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.refresh')} onClick={() => void model.refresh()} />
        <AppIconButton icon={<X aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.close')} onClick={closeFeedView} />
      </header>
      {adding ? <FeedAddSubscriptionForm busy={model.busy} onSubmit={async (url, allow) => {
        if (await model.addSubscription(url, allow)) setAdding(false);
      }} /> : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <FeedSourceButton active={model.sourceId === null} count={sumFeedUnreadCounts(counts)} label={t('desktop.feed.allPosts')} onClick={() => model.setSourceId(null)} />
        {model.subscriptions.length > 0 ? (
          <p className="px-2 pb-1 pt-3 text-ui-xs text-foreground/45">{t('desktop.feed.subscriptions')}</p>
        ) : (
          <p className="px-2 pt-3 text-ui-sm text-foreground/50">{t('desktop.feed.noSubscriptions')}</p>
        )}
        {model.subscriptions.map((source) => (
          <FeedSourceButton active={model.sourceId === source.id} count={counts[source.id] ?? 0} key={source.id} label={source.title} onClick={() => model.setSourceId(source.id)} />
        ))}
      </div>
    </nav>
  );
}
