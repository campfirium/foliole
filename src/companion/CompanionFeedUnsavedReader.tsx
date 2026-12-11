import { useMemo, useRef, useState, type ReactNode } from 'react';

import type { FeedItem } from '../../lib/core/feed/feedStore';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { SelectionCommandPayload } from '../shared/selectionCommandPayload';

import { annotateFeedPostFirst, FeedAnnotationLocateError } from './companionFeedFirstAnnotation';
import type { CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';
import type { CompanionReadingPageChrome } from './companionReadableArticleProps';
import { ImmersiveReadableArticle } from './CompanionReadableArticleSurface';
import type { CompanionSelectionAnnotationKind } from './CompanionSelectionAnnotationToolbar';
import { useCompanionFeedProgress } from './useCompanionFeedProgress';

/**
 * A post not in the library yet. Its first highlight, cloze or note saves the post's text as a Topic and lands on the
 * selected passage; the page then re-reads the post, which is now saved, and swaps to the Topic reader in place.
 */
export function UnsavedFeedReader(props: {
  item: FeedItem; onChanged(): void; onExit(): void; workspaceSync: CompanionFeedWorkspaceSync | null;
  pageChrome: CompanionReadingPageChrome; renderFooter(notice: string | null): ReactNode;
}) {
  const t = useTranslation();
  const { item, onChanged, workspaceSync } = props;
  const [notice, setNotice] = useState<string | null>(null);
  const busy = useRef(false);
  const progress = useCompanionFeedProgress(item.id);
  const create = useMemo(() => workspaceSync ? async (kind: CompanionSelectionAnnotationKind, payload: SelectionCommandPayload, note?: string) => {
    if (busy.current) return null;
    busy.current = true;
    try {
      const nodeId = await annotateFeedPostFirst({ kind, payload, postContent: item.content, postId: item.id, workspaceSync,
        ...(note !== undefined ? { note } : {}) });
      return nodeId;
    } catch (error) {
      setNotice(error instanceof FeedAnnotationLocateError ? t('desktop.feed.annotateNotLocated')
        : t('desktop.feed.failed', { message: error instanceof Error ? error.message : String(error) }));
      return null;
    } finally {
      busy.current = false;
      // The post may be saved even when the mark failed, so the page re-reads it either way.
      onChanged();
    }
  } : undefined, [item.content, item.id, onChanged, t, workspaceSync]);
  return <ImmersiveReadableArticle key={item.id} onExit={props.onExit} snapshot={null}
    collapsibleFooter pageChrome={props.pageChrome}
    onScrollMetricsChange={progress.handleScrollMetrics} restoreScrollRatio={progress.scrollRatio}
    readableArticle={{ content: item.content, hideTitleHeading: true, nodeId: `feed-item:${item.id}`,
      persistedNodeViewState: null, pdfAttachmentId: null, textAnchorDecorations: [], title: item.title }}
    {...(create ? { annotationDraft: true, onCreateSelectionAnnotation: create } : {})}
    footer={props.renderFooter(notice)} />;
}
