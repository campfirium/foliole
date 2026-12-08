import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppInput } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import type { ExternalLibrarySelection } from '../externalLibraryBrowseModel';

import { errorMessage, useFeedArticle, useFeedArticleCommands } from './feedArticleActions';
import { FeedArticleReader } from './FeedArticleReader';
import { FeedFilterControl, FeedItemList } from './FeedListParts';
import { useFeedSelectionAnnotation } from './feedSelectionAnnotation';
import { useFeedViewModel } from './useFeedViewModel';

type FeedSelection = Extract<ExternalLibrarySelection, { kind: 'feed' | 'feed_item' }>;

export function isFeedSelection(selection: ExternalLibrarySelection): selection is FeedSelection {
  return selection.kind === 'feed' || selection.kind === 'feed_item';
}

/** The list column of the main workspace while a Feed subscription is open in the library. */
export function FeedWorkspaceListPanel({ onOpenSelection, selection }: {
  onOpenSelection: (selection: ExternalLibrarySelection) => void;
  selection: FeedSelection;
}) {
  const { t } = useLocalization();
  const model = useFeedViewModel(t);
  const { select, setSourceId } = model;
  const itemId = selection.kind === 'feed_item' ? selection.itemId : null;
  useEffect(() => setSourceId(selection.sourceId), [selection.sourceId, setSourceId]);
  useEffect(() => select(itemId), [itemId, select]);
  return (
    <section aria-label={t('desktop.feed.title')} className="flex min-h-0 flex-1 flex-col" data-testid="feed-workspace-list">
      <div className="flex flex-col gap-2 px-3 pb-2 pt-2">
        <AppInput
          aria-label={t('desktop.feed.search')}
          onChange={(event) => model.setQuery(event.target.value)}
          placeholder={t('desktop.feed.search')}
          type="search"
          value={model.query}
        />
        <FeedFilterControl onChange={model.setFilter} value={model.filter} />
      </div>
      <FeedItemList activeId={itemId} items={model.items} onSelect={(id) => onOpenSelection({ itemId: id, kind: 'feed_item', sourceId: selection.sourceId })} />
    </section>
  );
}

/** The document area of the main workspace for a Feed post, with the workspace's back and forward. */
export function FeedWorkspaceDocumentSurface(props: {
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  onOpenNode: (nodeId: string) => void;
  selection: FeedSelection;
}) {
  const { t } = useLocalization();
  const itemId = props.selection.kind === 'feed_item' ? props.selection.itemId : null;
  const item = useFeedArticle(itemId);
  const commands = useFeedArticleCommands(t, props.onOpenNode);
  const readerRef = useRef<EditorAdapter | null>(null);
  useFeedSelectionAnnotation({
    adapterRef: readerRef,
    item,
    onFailed: (error) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })),
    onOpenNode: props.onOpenNode
  });
  const history = (
    <>
      <AppIconButton disabled={!props.canGoBack} icon={<ChevronLeft aria-hidden="true" size={16} strokeWidth={1.8} />} label={t('desktop.navigation.back')} onClick={props.onGoBack} />
      <AppIconButton disabled={!props.canGoForward} icon={<ChevronRight aria-hidden="true" size={16} strokeWidth={1.8} />} label={t('desktop.navigation.forward')} onClick={props.onGoForward} />
    </>
  );
  return (
    <section aria-label={t('desktop.feed.title')} className="workspace-region-main-document flex min-h-0 flex-1 flex-col" data-testid="feed-workspace-document">
      {item ? (
        <FeedArticleReader
          item={item}
          leading={history}
          onEditorReady={(adapter) => { readerRef.current = adapter; }}
          onOpenOriginal={() => commands.openOriginal(item)}
          onSave={() => void commands.save(item)}
          onToggleIgnored={() => void commands.setFlag('ignored', item.id, !item.isIgnored)}
          onToggleRead={() => void commands.setFlag('read', item.id, !item.isRead)}
        />
      ) : (
        <>
          <header className="flex min-h-[var(--workspace-top-toolbar-height)] items-center gap-1 px-3">{history}</header>
          <p className="flex flex-1 items-center justify-center text-ui-sm text-foreground/45">{t('desktop.feed.selectPost')}</p>
        </>
      )}
    </section>
  );
}
