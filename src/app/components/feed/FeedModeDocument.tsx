import { AlignLeft, CircleArrowOutUpRight, CircleCheck, CircleDot, LoaderCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { formatFeedTopicContent } from '../../../../lib/core/feed/feedTopicContent';
import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useAppearanceSettings } from '../../../features/settings/context/AppearanceSettingsProvider';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppToolbar, ToolbarActionGroup } from '../../../shared/ui';
import { DocumentOutlineLayer } from '../DocumentOutlineLayer';
import { DocumentPanelHeaderNavigation } from '../DocumentPanelHeaderNavigation';
import { READER_END_CUSHION_PADDING } from '../documentPanelSectionModel';
import { MarkdownEditorWithContextMenu } from '../MarkdownEditorWithContextMenu';
import { FeedPostMoreMenu } from '../WebPageRepairMenu';

import { FeedAnnotationSurface } from './FeedAnnotationSurface';
import { resolveFeedSaveButtonState, shouldFetchFullTextOnOpen, useFeedFullTextFetch } from './feedArticleActions';
import { SAVE_ICONS, SAVE_LABEL_KEYS } from './FeedArticleReader';
import { feedReadingPaddingStyle, useFeedReadingInlinePadding } from './feedReadingPadding';
import { useFeedLibraryTopic } from './useFeedLibraryTopic';
import { useFeedReadingProgress } from './useFeedReadingProgress';

export interface FeedModeDocumentProps {
  item: FeedItemWithLibraryMatch;
  onEditorReady: (adapter: EditorAdapter | null) => void;
  onOpenNode: (nodeId: string) => void;
  onOpenOriginal: () => void;
  onSave: () => void;
  onSelect: (itemId: string) => void;
  onToggleRead: () => void;
  showDocumentOutline?: boolean;
}

const ICON_BUTTON_CLASS_NAME = 'text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground';

/** Back and forward through the posts opened in this Feed visit, like the library's document history. */
function useFeedReadingHistory(currentId: string, onSelect: (itemId: string) => void) {
  const [state, setState] = useState<{ index: number; ids: string[] }>({ ids: [currentId], index: 0 });
  const travelling = useRef<string | null>(null);
  useEffect(() => {
    if (travelling.current === currentId) {
      travelling.current = null;
      return;
    }
    setState((previous) => previous.ids[previous.index] === currentId ? previous
      : { ids: [...previous.ids.slice(0, previous.index + 1), currentId], index: previous.index + 1 });
  }, [currentId]);
  const go = useCallback((step: -1 | 1) => {
    const target = state.ids[state.index + step];
    if (!target) return;
    travelling.current = target;
    setState({ ...state, index: state.index + step });
    onSelect(target);
  }, [onSelect, state]);
  return { canGoBack: state.index > 0, canGoForward: state.index < state.ids.length - 1, go };
}

function FeedSourceActions({ canFetch, fetching, item, onFetchFullText, onOpenOriginal }: {
  canFetch: boolean;
  fetching: boolean;
  item: FeedItemWithLibraryMatch;
  onFetchFullText: () => void;
  onOpenOriginal: () => void;
}) {
  const { t } = useLocalization();
  if (!item.url) return null;
  const fetchLabel = t(fetching ? 'desktop.feed.fullText.fetching' : 'desktop.feed.fullText.fetch');
  const openLabel = t('desktop.feed.openOriginal');
  return (
    <>
      {canFetch ? (
        <AppIconButton
          className={ICON_BUTTON_CLASS_NAME}
          data-testid="feed-fetch-full-text"
          disabled={fetching}
          icon={fetching
            ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" size={15} strokeWidth={1.8} />
            : <AlignLeft aria-hidden="true" size={15} strokeWidth={1.8} />}
          label={fetchLabel}
          onClick={onFetchFullText}
          title={fetchLabel}
        />
      ) : null}
      <AppIconButton
        className={ICON_BUTTON_CLASS_NAME}
        icon={<CircleArrowOutUpRight aria-hidden="true" size={15} strokeWidth={1.8} />}
        label={openLabel}
        onClick={onOpenOriginal}
        title={openLabel}
      />
      <FeedPostMoreMenu className={ICON_BUTTON_CLASS_NAME} url={item.url} />
    </>
  );
}

function FeedDocumentHeader(props: FeedModeDocumentProps & { fullText: FullTextFetch; showsFeedText: boolean }) {
  const { t } = useLocalization();
  const { item } = props;
  const history = useFeedReadingHistory(item.id, props.onSelect);
  const { busyIds, fetchFullText } = props.fullText;
  // Once per opened post: later updates of the same post do not ask its site again.
  useEffect(() => {
    if (shouldFetchFullTextOnOpen(item)) void fetchFullText(item, true);
  }, [fetchFullText, item]);
  const saveState = resolveFeedSaveButtonState(item);
  const readLabel = t(item.isRead ? 'desktop.feed.markUnread' : 'desktop.feed.markRead');
  return (
    <AppToolbar as="header" className="min-h-8">
      <h2 className="sr-only">{t('desktop.document.content')}</h2>
      {/* Reserves the reader scroller's gutter, so this rail centers on the same column as the post. */}
      <div className="min-w-0 flex-1 overflow-hidden [container-type:inline-size] [scrollbar-gutter:stable] [scrollbar-width:thin]">
        <div className="mx-auto grid w-full max-w-[var(--document-max-width)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-[var(--document-content-inline-padding)]">
          <div className="-ml-3">
            <DocumentPanelHeaderNavigation
              canGoBack={history.canGoBack}
              canGoForward={history.canGoForward}
              canGoParent={false}
              onGoBack={() => history.go(-1)}
              onGoForward={() => history.go(1)}
              onGoParent={() => undefined}
            />
          </div>
          <span aria-hidden="true" />
          <ToolbarActionGroup ariaLabel={t('desktop.document.editorActions')} className="-mr-2.5 justify-end">
            <AppIconButton
              aria-pressed={item.isRead}
              className={`${ICON_BUTTON_CLASS_NAME} aria-pressed:text-[var(--role-accent)]`}
              data-testid="feed-read-toggle"
              icon={item.isRead
                ? <CircleCheck aria-hidden="true" size={15} strokeWidth={1.9} />
                : <CircleDot aria-hidden="true" size={15} strokeWidth={1.9} />}
              label={readLabel}
              onClick={props.onToggleRead}
              title={readLabel}
            />
            <AppIconButton
              aria-pressed={saveState !== 'save'}
              className={`${ICON_BUTTON_CLASS_NAME} aria-pressed:text-[var(--role-accent)]`}
              data-feed-save-state={saveState}
              icon={SAVE_ICONS[saveState]}
              label={t(SAVE_LABEL_KEYS[saveState])}
              onClick={props.onSave}
            />
            <FeedSourceActions
              // A post read from its library Topic would not change, and a full one has nothing left to fetch.
              canFetch={props.showsFeedText && item.fetchedHere && item.contentKind === 'summary'}
              fetching={busyIds.has(item.id)}
              item={item}
              onFetchFullText={() => void fetchFullText(item)}
              onOpenOriginal={props.onOpenOriginal}
            />
          </ToolbarActionGroup>
        </div>
      </div>
    </AppToolbar>
  );
}

type FullTextFetch = ReturnType<typeof useFeedFullTextFetch>;

/** The post as the reader shows it: the same YAML header and title a saved Topic starts with, then the post. */
export function formatFeedModeMarkdown(item: FeedItemWithLibraryMatch) {
  return formatFeedTopicContent(item);
}

/** The post's text: its library Topic when it has one, otherwise the Feed text under its title and meta line. */
function FeedModeEditor({ item, onReady, topic }: {
  item: FeedItemWithLibraryMatch;
  onReady: (adapter: EditorAdapter | null) => void;
  topic: ReturnType<typeof useFeedLibraryTopic>;
}) {
  const { editorAppearanceKey, feedFrontmatterMetaFields } = useAppearanceSettings();
  // Both Feed editors are remounted when the Feed field list changes.
  const appearanceKey = `${editorAppearanceKey}-${feedFrontmatterMetaFields}`;
  if (topic.kind === 'loading') return null;
  return topic.kind === 'topic' ? (
          <MarkdownEditorWithContextMenu
            article
            menuTitle={item.title}
            className="h-full"
            contentPaddingBottom={READER_END_CUSHION_PADDING}
            frontmatterMetaFields={feedFrontmatterMetaFields}
            hideTitleHeading={topic.hideTitleHeading}
            key={`feed-topic-${appearanceKey}-${item.id}-${topic.nodeId}`}
            nodeId={topic.nodeId}
            onChange={() => undefined}
            onReady={onReady}
            readOnly
            textAnchorDecorations={topic.decorations}
            value={topic.content}
          />
        ) : (
          <MarkdownEditorWithContextMenu
            article
            menuTitle={item.title}
            className="h-full"
            contentPaddingBottom={READER_END_CUSHION_PADDING}
            frontmatterMetaFields={feedFrontmatterMetaFields}
            key={`feed-article-${appearanceKey}-${item.id}`}
            nodeId={null}
            onChange={() => undefined}
            onReady={onReady}
            readOnly
            value={formatFeedModeMarkdown(item)}
          />
  );
}

/**
 * One post in the document column, under the frame's own document header. A post in the
 * library is read from its Topic, with the Topic's highlights, clozes and notes; any other
 * post shows the Feed text.
 */
export function FeedModeDocument(props: FeedModeDocumentProps) {
  const { t } = useLocalization();
  const { readingContentWidth } = useAppearanceSettings();
  const topic = useFeedLibraryTopic(props.item);
  const editorRef = useRef<EditorAdapter | null>(null);
  const { onEditorReady } = props;
  const trackEditor = useCallback((adapter: EditorAdapter | null) => {
    editorRef.current = adapter;
    onEditorReady(adapter);
  }, [onEditorReady]);
  const fullText = useFeedFullTextFetch(t);
  const handleEditorReady = useFeedReadingProgress(props.item, trackEditor, topic.kind);
  const readingPadding = useFeedReadingInlinePadding();
  const outlineContent = topic.kind === 'topic' ? topic.content : formatFeedModeMarkdown(props.item);
  // A post not in the library yet, or whose Topic is in the trash, is annotated on its Feed text: the first annotation saves or restores it.
  const openSurfaceNodeId = topic.kind === 'topic' ? topic.nodeId
    : ['save', 'restore'].includes(resolveFeedSaveButtonState(props.item)) ? props.item.topicNodeId : null;
  // While the reader turns into the Topic just saved, the surface stays: a note may be being written on it.
  const lastSurface = useRef<{ itemId: string; nodeId: string } | null>(null);
  if (openSurfaceNodeId) lastSurface.current = { itemId: props.item.id, nodeId: openSurfaceNodeId };
  const surfaceNodeId = lastSurface.current?.itemId === props.item.id ? lastSurface.current.nodeId : null;
  return (
    <article
      className="flex h-full min-h-0 flex-col [container-type:inline-size]"
      data-feed-article={props.item.id}
      data-feed-reader-source={topic.kind}
      data-testid="feed-article-reader"
      style={feedReadingPaddingStyle(readingPadding)}
    >
      <FeedDocumentHeader {...props} fullText={fullText} showsFeedText={topic.kind === 'feed'} />
      <div className="relative min-h-0 flex-1">
        {props.showDocumentOutline !== false && topic.kind !== 'loading' ? (
          <DocumentOutlineLayer
            content={outlineContent}
            documentMaxWidth={readingContentWidth}
            onResolveDocumentPositionAtViewportY={(clientY) => editorRef.current?.getDocumentPositionAtViewportY(clientY) ?? null}
            onRevealPosition={(position) => editorRef.current?.revealPosition(position)}
          />
        ) : null}
        {surfaceNodeId ? (
          <FeedAnnotationSurface
            draft={topic.kind !== 'topic'}
            editorRef={editorRef}
            item={props.item}
            nodeId={surfaceNodeId}
            onOpenNode={props.onOpenNode}
            readerBodyStart={formatFeedModeMarkdown({ ...props.item, content: '' }).length}
          />
        ) : null}
        <FeedModeEditor item={props.item} onReady={handleEditorReady} topic={topic} />
      </div>
    </article>
  );
}
