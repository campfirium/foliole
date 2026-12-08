import { CheckCheck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppInput } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage, useFeedArticle, useFeedArticleCommands } from './feedArticleActions';
import { FeedArticleReader } from './FeedArticleReader';
import { FeedFilterControl, FeedItemList } from './FeedListParts';
import { FeedManagementPanel } from './FeedManagementPanel';
import { useFeedSelectionAnnotation } from './feedSelectionAnnotation';
import { FeedSubscriptionColumn } from './FeedSubscriptionColumn';
import { handleFeedViewShortcut } from './feedViewShortcuts';
import { closeFeedView } from './feedViewStore';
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
  const [managing, setManaging] = useState(false);
  useFeedViewShortcuts(model, commands, current, searchRef, !managing);

  if (managing) {
    return (
      <section aria-label={t('desktop.feed.title')} className="grid h-full min-h-0 grid-cols-[220px_minmax(0,1fr)] bg-[var(--role-content-bg)]" data-testid="feed-view">
        <FeedSubscriptionColumn managing model={model} onManagingChange={setManaging} />
        <FeedManagementPanel remoteSources={model.remoteSources} subscriptions={model.subscriptions} />
      </section>
    );
  }

  return (
    <section aria-label={t('desktop.feed.title')} className="grid h-full min-h-0 grid-cols-[220px_340px_minmax(0,1fr)] bg-[var(--role-content-bg)]" data-testid="feed-view">
      <FeedSubscriptionColumn managing={false} model={model} onManagingChange={setManaging} />
      <FeedPostColumn model={model} searchRef={searchRef} />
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

function FeedPostColumn({ model, searchRef }: { model: FeedViewModel; searchRef: RefObject<HTMLInputElement | null> }) {
  const { t } = useLocalization();
  return (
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
  );
}

function useFeedViewShortcuts(
  model: FeedViewModel,
  commands: FeedArticleCommands,
  current: FeedItemWithLibraryMatch | null,
  searchRef: RefObject<HTMLInputElement | null>,
  enabled: boolean
) {
  useEffect(() => {
    if (!enabled) return;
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
  }, [commands, current, enabled, model, searchRef]);
}
