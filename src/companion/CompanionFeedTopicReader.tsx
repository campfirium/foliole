import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';

import type { CompanionReadableArticle } from '../shared/platform/companionReadableArticle';

import { CompanionReadingClozeLayers } from './CompanionFormulaClozeLayer';
import { resolveNodeMutationProps } from './companionNodeMutationProps';
import type { CompanionReadingPageChrome } from './companionReadableArticleProps';
import { ImmersiveReadableArticle } from './CompanionReadableArticleSurface';
import { CompanionReadingActivity } from './companionReadingActivity';
import { useCompanionReadableArticleLoader } from './useCompanionReadableArticleLoader';
import { useCompanionScrollSave } from './useCompanionViewStateSync';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

export type CompanionFeedWorkspaceSync = ReturnType<typeof useCompanionWorkspaceSync>;

/**
 * Loads the library Topic of a saved post with its own loader. The shell's loader has a single slot that its
 * own demand clears whenever the directory is showing, so it cannot hold an article the Feed page opened.
 */
export function useFeedTopicArticle(workspaceSync: CompanionFeedWorkspaceSync | null, nodeId: string | null) {
  // The loader keeps the article in refs; this state is only what re-renders the hook when it changes.
  const [, setArticle] = useState<CompanionReadableArticle | null>(null);
  const refresh = useMemo(() => workspaceSync ? () => workspaceSync.refreshAfterMutation() : undefined, [workspaceSync]);
  const { openReadableArticle, readableArticle } = useCompanionReadableArticleLoader(
    workspaceSync?.state.workspace_snapshot ?? null, setArticle, refresh);
  const ready = workspaceSync?.isWorkspaceSyncStateReady === true;
  useEffect(() => {
    void Promise.resolve(openReadableArticle(ready ? nodeId : null)).catch(() => undefined);
  }, [nodeId, openReadableArticle, ready]);
  return readableArticle?.nodeId === nodeId ? readableArticle : null;
}

/** The Feed page's reader for a saved post: the library Topic, with its annotations, kept inside the Feed page. */
export function FeedTopicReader(props: {
  article: CompanionReadableArticle;
  footer: ReactNode;
  onExit(): void;
  pageChrome: CompanionReadingPageChrome;
  workspaceSync: CompanionFeedWorkspaceSync;
}) {
  const { article, workspaceSync } = props;
  const [, changed] = useReducer((value: number) => value + 1, 0);
  const libraryScope = workspaceSync.state.workspace_snapshot?.libraryScope;
  const activity = useMemo(() => new CompanionReadingActivity(article.nodeId, changed), [article.nodeId, libraryScope]);
  const handleViewScroll = useCompanionScrollSave(article.nodeId);
  useEffect(() => {
    activity.flushPosition = () => handleViewScroll.flush();
    return () => { activity.flushPosition = null; };
  }, [activity, handleViewScroll]);
  // The Feed's text is read-only: only annotations are offered, never body editing or restoring.
  const { onAddExistingHighlightNote, onAdjustExistingHighlightRange, onCreateSelectionAnnotation, onDeleteExistingHighlight } =
    resolveNodeMutationProps(workspaceSync, activity, article.nodeId);
  return <CompanionReadingClozeLayers activity={activity} nodeId={article.nodeId} workspaceSync={workspaceSync}
    content={article.content} versionId={article.currentVersionId ?? null}>
    <ImmersiveReadableArticle key={article.nodeId} activity={activity} footer={props.footer} onExit={props.onExit}
      collapsibleFooter pageChrome={props.pageChrome}
      onScrollTopChange={handleViewScroll} readableArticle={{ ...article, hideTitleHeading: true }} snapshot={workspaceSync.state.workspace_snapshot}
      {...(onAddExistingHighlightNote ? { onAddExistingHighlightNote } : {})}
      {...(onAdjustExistingHighlightRange ? { onAdjustExistingHighlightRange } : {})}
      {...(onCreateSelectionAnnotation ? { onCreateSelectionAnnotation } : {})}
      {...(onDeleteExistingHighlight ? { onDeleteExistingHighlight } : {})} />
  </CompanionReadingClozeLayers>;
}
