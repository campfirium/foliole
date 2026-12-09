import './FeedModeDocument.css';

import { Check } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { MarkdownEditor } from '../../../features/editor/components/MarkdownEditor';
import { useAppearanceSettings } from '../../../features/settings/context/AppearanceSettingsProvider';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger,
  AppIconButton,
  AppToolbar,
  ToolbarActionGroup
} from '../../../shared/ui';
import { MoreOptionsIcon } from '../DocumentPanelHeaderIcons';
import { DocumentPanelHeaderNavigation } from '../DocumentPanelHeaderNavigation';
import { READER_END_CUSHION_PADDING } from '../documentPanelSectionModel';

import { FeedAnnotationSurface } from './FeedAnnotationSurface';
import { resolveFeedSaveButtonState, shouldFetchFullTextOnOpen, useFeedFullTextFetch } from './feedArticleActions';
import { feedArticleMeta, SAVE_ICONS, SAVE_LABEL_KEYS } from './FeedArticleReader';
import { feedReadingPaddingStyle, useFeedReadingInlinePadding } from './feedReadingPadding';
import { FeedSummaryNote } from './FeedSummaryNote';
import { useFeedLibraryTopic } from './useFeedLibraryTopic';
import { useFeedReadingProgress } from './useFeedReadingProgress';

export interface FeedModeDocumentProps {
  item: FeedItemWithLibraryMatch;
  onEditorReady: (adapter: EditorAdapter | null) => void;
  onOpenNode: (nodeId: string) => void;
  onOpenOriginal: () => void;
  onSave: () => void;
  onSelect: (itemId: string) => void;
  onToggleIgnored: () => void;
  onToggleRead: () => void;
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

function FeedDocumentMoreMenu({
  fetching,
  item,
  onFetchFullText,
  onOpenOriginal,
  onToggleIgnored,
  onToggleRead
}: {
  fetching: boolean;
  item: FeedItemWithLibraryMatch;
  onFetchFullText: () => void;
  onOpenOriginal: () => void;
  onToggleIgnored: () => void;
  onToggleRead: () => void;
}) {
  const { t } = useLocalization();
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <AppIconButton className={ICON_BUTTON_CLASS_NAME} icon={<MoreOptionsIcon />} label={t('desktop.feed.moreActions', { title: item.title })} />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end" sideOffset={6}>
        {item.fetchedHere && item.url ? (
          <AppDropdownMenuItem data-testid="feed-fetch-full-text" disabled={fetching} onSelect={onFetchFullText}>
            {fetching ? t('desktop.feed.fullText.fetching') : t('desktop.feed.fullText.fetch')}
          </AppDropdownMenuItem>
        ) : null}
        {item.url ? (
          <AppDropdownMenuItem onSelect={onOpenOriginal}>{t('desktop.feed.openOriginal')}</AppDropdownMenuItem>
        ) : null}
        {item.url ? <AppDropdownMenuSeparator /> : null}
        <AppDropdownMenuItem onSelect={onToggleRead}>{item.isRead ? t('desktop.feed.markUnread') : t('desktop.feed.markRead')}</AppDropdownMenuItem>
        <AppDropdownMenuItem data-testid="feed-ignore-toggle" onSelect={onToggleIgnored}>{item.isIgnored ? t('desktop.feed.unignore') : t('desktop.feed.ignore')}</AppDropdownMenuItem>
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

/** The frame's document header: navigation on the left; checkmark read toggle, bookmark save and a ⋯ menu on the right. */
function FeedDocumentHeader(props: FeedModeDocumentProps & { fullText: FullTextFetch }) {
  const { t } = useLocalization();
  const { item } = props;
  const history = useFeedReadingHistory(item.id, props.onSelect);
  const { busyIds, fetchFullText } = props.fullText;
  // Once per opened post: later updates of the same post do not ask its site again.
  useEffect(() => {
    if (shouldFetchFullTextOnOpen(item)) void fetchFullText(item, true);
  }, [fetchFullText, item]);
  const saveState = resolveFeedSaveButtonState(item);
  return (
    <AppToolbar as="header" className="min-h-8">
      <h2 className="sr-only">{t('desktop.document.content')}</h2>
      <div className="[container-type:inline-size] min-w-0 flex-1">
        <div className="mx-auto grid w-full max-w-[var(--document-max-width)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-[var(--document-content-inline-padding)]">
          <DocumentPanelHeaderNavigation
            canGoBack={history.canGoBack}
            canGoForward={history.canGoForward}
            canGoParent={false}
            onGoBack={() => history.go(-1)}
            onGoForward={() => history.go(1)}
            onGoParent={() => undefined}
          />
          <span aria-hidden="true" />
          <ToolbarActionGroup ariaLabel={t('desktop.document.editorActions')} className="justify-end">
            <AppIconButton
              aria-pressed={item.isRead}
              className={`${ICON_BUTTON_CLASS_NAME} aria-pressed:text-[var(--role-accent)]`}
              data-testid="feed-read-toggle"
              icon={<Check aria-hidden="true" size={15} strokeWidth={1.9} />}
              label={item.isRead ? t('desktop.feed.markUnread') : t('desktop.feed.markRead')}
              onClick={props.onToggleRead}
            />
            <AppIconButton
              aria-pressed={saveState !== 'save'}
              className={`${ICON_BUTTON_CLASS_NAME} aria-pressed:text-[var(--role-accent)]`}
              data-feed-save-state={saveState}
              icon={SAVE_ICONS[saveState]}
              label={t(SAVE_LABEL_KEYS[saveState])}
              onClick={props.onSave}
            />
            <FeedDocumentMoreMenu
              fetching={busyIds.has(item.id)}
              item={item}
              onFetchFullText={() => void fetchFullText(item)}
              onOpenOriginal={props.onOpenOriginal}
              onToggleIgnored={props.onToggleIgnored}
              onToggleRead={props.onToggleRead}
            />
          </ToolbarActionGroup>
        </div>
      </div>
    </AppToolbar>
  );
}

type FullTextFetch = ReturnType<typeof useFeedFullTextFetch>;

/** Title, then a quiet line (styled by FeedModeDocument.css) with source, author, date and reading time, then the post. */
export function formatFeedModeMarkdown(item: FeedItemWithLibraryMatch, meta: string) {
  return meta ? `# ${item.title}\n\n${meta}\n\n${item.content}` : `# ${item.title}\n\n${item.content}`;
}

/** The post's text: its library Topic when it has one, otherwise the Feed text under its title and meta line. */
function FeedModeEditor({ item, meta, onReady, topic }: {
  item: FeedItemWithLibraryMatch;
  meta: string;
  onReady: (adapter: EditorAdapter | null) => void;
  topic: ReturnType<typeof useFeedLibraryTopic>;
}) {
  const { editorAppearanceKey } = useAppearanceSettings();
  if (topic.kind === 'loading') return null;
  return topic.kind === 'topic' ? (
          <MarkdownEditor
            className="h-full"
            contentPaddingBottom={READER_END_CUSHION_PADDING}
            hideTitleHeading={topic.hideTitleHeading}
            key={`feed-topic-${editorAppearanceKey}-${item.id}-${topic.nodeId}`}
            nodeId={topic.nodeId}
            onChange={() => undefined}
            onReady={onReady}
            readOnly
            textAnchorDecorations={topic.decorations}
            value={topic.content}
          />
        ) : (
          <MarkdownEditor
            className="h-full"
            contentPaddingBottom={READER_END_CUSHION_PADDING}
            key={`feed-article-${editorAppearanceKey}-${item.id}`}
            nodeId={null}
            onChange={() => undefined}
            onReady={onReady}
            readOnly
            value={formatFeedModeMarkdown(item, meta)}
          />
  );
}

/**
 * One post in the document column, under the frame's own document header. A post in the
 * library is read from its Topic, with the Topic's highlights, clozes and notes; any other
 * post shows the Feed text.
 */
export function FeedModeDocument(props: FeedModeDocumentProps) {
  const { locale, t } = useLocalization();
  const topic = useFeedLibraryTopic(props.item);
  const editorRef = useRef<EditorAdapter | null>(null);
  const { onEditorReady } = props;
  const trackEditor = useCallback((adapter: EditorAdapter | null) => {
    editorRef.current = adapter;
    onEditorReady(adapter);
  }, [onEditorReady]);
  const fullText = useFeedFullTextFetch(t);
  const handleEditorReady = useFeedReadingProgress(props.item, trackEditor, topic.kind);
  const meta = feedArticleMeta(props.item, locale, t);
  const readingPadding = useFeedReadingInlinePadding();
  // A post not in the library yet, or whose Topic is in the trash, is annotated on its Feed text: the first annotation saves or restores it.
  const surfaceNodeId = topic.kind === 'topic' ? topic.nodeId
    : ['save', 'restore'].includes(resolveFeedSaveButtonState(props.item)) ? props.item.topicNodeId : null;
  return (
    <article
      className="flex h-full min-h-0 flex-col [container-type:inline-size]"
      data-feed-article={props.item.id}
      data-feed-reader-source={topic.kind}
      data-testid="feed-article-reader"
      style={feedReadingPaddingStyle(readingPadding)}
    >
      <FeedDocumentHeader {...props} fullText={fullText} />
      <FeedSummaryNote fullText={fullText} item={props.item} onOpenOriginal={props.onOpenOriginal} />
      <div className="min-h-0 flex-1">
        {surfaceNodeId ? (
          <FeedAnnotationSurface
            draft={topic.kind !== 'topic'}
            editorRef={editorRef}
            item={props.item}
            nodeId={surfaceNodeId}
            onOpenNode={props.onOpenNode}
            readerBodyStart={formatFeedModeMarkdown({ ...props.item, content: '' }, meta).length}
          />
        ) : null}
        <FeedModeEditor item={props.item} meta={meta} onReady={handleEditorReady} topic={topic} />
      </div>
    </article>
  );
}
