import { useEffect, useMemo, useRef, useState } from 'react';

import type { FeedItemSummary } from '../../../../lib/core/feed/feedStore';
import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import type { Node } from '../../../features/nodes/model/nodeTypes';
import { useLocalization, type Translate } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import type { ExternalDocumentPreview } from '../../../shared/platform/externalDocumentPreviewRepository';
import { AppEmptyState } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import { useWorkspaceContentSort } from '../../hooks/useWorkspaceContentSort';
import type { ExternalLibraryDocumentItem, ExternalLibrarySelection } from '../externalLibraryBrowseModel';
import { ExternalDocumentListBody } from '../ExternalLibraryDocumentRows';
import { ExternalLibraryListToolbar } from '../ExternalLibraryListToolbar';
import { createExternalHeaderNode, ExternalLibraryPreviewSurface, type ExternalPreviewBreadcrumb } from '../ExternalLibraryPreviewSurface';
import { normalizeWorkspaceContentSort, sortExternalDocuments } from '../workspaceContentSort';

import { errorMessage, resolveFeedSaveButtonState, shouldFetchFullTextOnOpen, useFeedArticle, useFeedArticleCommands, useFeedFullTextFetch } from './feedArticleActions';
import { formatFeedReaderMarkdown } from './FeedArticleReader';
import { useFeedSelectionAnnotation } from './feedSelectionAnnotation';
import { notifyFeedDataChanged } from './feedViewStore';
import { useFeedReadingProgress } from './useFeedReadingProgress';
import { useFeedRemoteSources, useFeedSubscriptions, useFeedViewModel } from './useFeedViewModel';

type FeedSelection = Extract<ExternalLibrarySelection, { kind: 'feed' | 'feed_item' }>;

/** Feed posts travel through the external library's list and preview as documents of this folder. */
const FEED_FOLDER_ID = 'feed';
const FEED_PATH_PREFIX = 'feed:';

export function isFeedSelection(selection: ExternalLibrarySelection): selection is FeedSelection {
  return selection.kind === 'feed' || selection.kind === 'feed_item';
}

function toFeedDocument(item: FeedItemSummary): ExternalLibraryDocumentItem {
  return {
    absolutePath: `${FEED_PATH_PREFIX}${item.id}`,
    extension: 'md',
    fileName: item.title,
    folderId: FEED_FOLDER_ID,
    modifiedAt: item.publishedAt ?? item.fetchedAt,
    openingText: item.summary,
    relativePath: item.title,
    title: item.title
  };
}

/** Keeps the list's scope and open post in step with what the library column has selected. */
function useFeedSelectionSync(model: ReturnType<typeof useFeedViewModel>, selection: FeedSelection, itemId: string | null) {
  const { select, setFilter, setGroupName, setSourceId } = model;
  const { groupName, sourceId } = selection;
  useEffect(() => setFilter('all'), [setFilter]);
  useEffect(() => {
    if (groupName) setGroupName(groupName);
    else setSourceId(sourceId);
  }, [groupName, sourceId, setGroupName, setSourceId]);
  useEffect(() => select(itemId), [itemId, select]);
}

/** The list column while Feed is open in the library: the external folder list, filled with posts. */
export function FeedWorkspaceListPanel({ onOpenSelection, selection }: {
  onOpenSelection: (selection: ExternalLibrarySelection) => void;
  selection: FeedSelection;
}) {
  const { t } = useLocalization();
  const model = useFeedViewModel(t);
  const { groupName } = selection;
  const [isRefreshing, setIsRefreshing] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const itemId = selection.kind === 'feed_item' ? selection.itemId : null;
  useFeedSelectionSync(model, selection, itemId);
  const contentSort = useWorkspaceContentSort(`feed:${selection.sourceId ?? (groupName ? `group:${groupName}` : 'all')}`);
  const normalizedSort = normalizeWorkspaceContentSort(contentSort.sort, ['modifiedAt', 'name']);
  const documents = useMemo(
    () => sortExternalDocuments(model.items.map(toFeedDocument), normalizedSort),
    [model.items, normalizedSort]
  );
  const refresh = {
    isRefreshing,
    onRefresh: () => {
      if (isRefreshing) return;
      setIsRefreshing(true);
      void getFeedRepository()?.refreshAll().then(() => notifyFeedDataChanged()).finally(() => setIsRefreshing(false));
    }
  };
  return (
    <aside aria-label={t('desktop.feed.title')} className="workspace-region-main-topic flex min-h-0 min-w-0 flex-1 flex-col text-foreground" data-testid="feed-workspace-list">
      <ExternalLibraryListToolbar
        canRefresh
        contentSort={contentSort}
        normalizedSort={normalizedSort}
        onChangeSearchQuery={model.setQuery}
        refresh={refresh}
        searchQuery={model.query}
        selection={selection}
      />
      <div ref={scrollContainerRef} className="app-scrollbar workspace-region-main-topic min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 pt-2">
        <ExternalDocumentListBody
          documents={documents}
          emptyState={{ description: t('desktop.feed.empty'), title: t('desktop.feed.title') }}
          isLoading={false}
          onOpenDocument={(document) => onOpenSelection({
            itemId: document.absolutePath.slice(FEED_PATH_PREFIX.length),
            kind: 'feed_item',
            sourceId: selection.sourceId,
            ...(groupName ? { groupName } : {})
          })}
          onOpenExternalSelection={onOpenSelection}
          scrollContainerRef={scrollContainerRef}
          selection={itemId
            ? { absolutePath: `${FEED_PATH_PREFIX}${itemId}`, folderId: FEED_FOLDER_ID, kind: 'document' }
            : selection}
        />
      </div>
    </aside>
  );
}

interface FeedDocumentSurfaceProps {
  canGoBack: boolean;
  canGoForward: boolean;
  documentMaxWidth: number;
  editorAppearanceKey: string;
  onGoBack: () => void;
  onGoForward: () => void;
  onOpenNode: (nodeId: string) => void;
  onOpenSelection: (selection: ExternalLibrarySelection) => void;
  onPreviewEditorReady: (adapter: EditorAdapter | null) => void;
  selection: FeedSelection;
}

/** The document area for a Feed post: the external document preview, with Import saving the post. */
export function FeedWorkspaceDocumentSurface(props: FeedDocumentSurfaceProps) {
  const { t } = useLocalization();
  const itemId = props.selection.kind === 'feed_item' ? props.selection.itemId : null;
  const item = useFeedArticle(itemId);
  if (!item) {
    return (
      <section aria-label={t('desktop.externalLibrary.documentArea')} className="workspace-region-main-document flex min-h-0 flex-1 items-center justify-center px-6">
        <AppEmptyState description={t('desktop.feed.selectPost')} title={t('desktop.feed.title')} />
      </section>
    );
  }
  return <FeedPostPreview {...props} item={item} />;
}

const READ_ONLY_EDITING = {
  content: '',
  flushSave: async () => true,
  handleChange: () => undefined,
  isEditable: false,
  reloadFromDisk: async () => undefined,
  status: 'saved' as const
};

function FeedPostPreview(props: FeedDocumentSurfaceProps & { item: FeedItemWithLibraryMatch }) {
  const { t } = useLocalization();
  const { item } = props;
  const commands = useFeedArticleCommands(t, props.onOpenNode);
  const [isSaving, setIsSaving] = useState(false);
  const readerRef = useRef<EditorAdapter | null>(null);
  const { onPreviewEditorReady } = props;
  const handleEditorReady = useFeedReadingProgress(item, (adapter) => {
    readerRef.current = adapter;
    onPreviewEditorReady(adapter);
  });
  useFeedSelectionAnnotation({
    adapterRef: readerRef,
    item,
    onFailed: (error) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })),
    onOpenNode: props.onOpenNode
  });
  const { fetchFullText } = useFeedFullTextFetch(t);
  useEffect(() => {
    if (shouldFetchFullTextOnOpen(item)) void fetchFullText(item, true);
  }, [fetchFullText, item]);
  const subscriptionTitle = useFeedSubscriptionTitle(item);
  const preview = useMemo(() => toFeedPreview(item), [item]);
  return (
    <ExternalLibraryPreviewSurface
      breadcrumb={buildFeedBreadcrumb(item, subscriptionTitle, t)}
      canGoBack={props.canGoBack}
      canGoForward={props.canGoForward}
      documentMaxWidth={props.documentMaxWidth}
      editorAppearanceKey={props.editorAppearanceKey}
      isImporting={isSaving}
      localFileEditing={READ_ONLY_EDITING}
      onGoBack={props.onGoBack}
      onGoForward={props.onGoForward}
      onHandleImport={() => {
        setIsSaving(true);
        void commands.save(item).finally(() => setIsSaving(false));
      }}
      onOpenImportedNodeId={props.onOpenNode}
      onOpenSelection={props.onOpenSelection}
      onPreviewEditorReady={handleEditorReady}
      preview={preview}
      repairUrl={item.url}
      sourceUrl={item.url}
    />
  );
}

function toFeedPreview(item: FeedItemWithLibraryMatch): ExternalDocumentPreview {
  const state = resolveFeedSaveButtonState(item);
  return {
    absolutePath: `${FEED_PATH_PREFIX}${item.id}`,
    content: formatFeedReaderMarkdown(item),
    extension: 'md',
    fileName: item.title,
    folderId: FEED_FOLDER_ID,
    folderPath: '',
    importedNodeId: state === 'saved' ? item.topicNodeId : state === 'in_library' ? item.readwiseNodeId : null,
    relativePath: item.title
  };
}

function useFeedSubscriptionTitle(item: FeedItemWithLibraryMatch) {
  const subscriptions = useFeedSubscriptions();
  const remoteSources = useFeedRemoteSources();
  return [...subscriptions, ...remoteSources].find((source) => source.id === item.sourceId)?.title ?? item.siteName ?? '';
}

/** Feed / subscription / post, like a document's folder path. */
function buildFeedBreadcrumb(item: FeedItemWithLibraryMatch, subscriptionTitle: string, t: Translate): ExternalPreviewBreadcrumb {
  const rootId = 'feed:root';
  const sourceNodeId = `feed:source:${item.sourceId}`;
  const activeNodeId = `feed:item:${item.id}`;
  const nodesById: Record<string, Node> = {
    [rootId]: createExternalHeaderNode(rootId, null, t('desktop.feed.librarySection'), 'folder'),
    [sourceNodeId]: createExternalHeaderNode(sourceNodeId, rootId, subscriptionTitle, 'folder'),
    [activeNodeId]: createExternalHeaderNode(activeNodeId, sourceNodeId, item.title, 'topic')
  };
  return {
    activeNodeId,
    nodesById,
    selectionsByNodeId: {
      [rootId]: { kind: 'feed', sourceId: null },
      [sourceNodeId]: { kind: 'feed', sourceId: item.sourceId }
    }
  };
}
