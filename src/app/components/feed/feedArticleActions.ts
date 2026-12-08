import { useCallback, useEffect, useState } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { Translate } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { openExternalUrl } from '../../../shared/platform/runtimeExternalNavigation';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { notifyFeedDataChanged, useFeedDataRevision } from './feedViewStore';

export type FeedSaveButtonState = 'save' | 'saved' | 'restore' | 'in_library';

export function resolveFeedSaveButtonState(item: FeedItemWithLibraryMatch): FeedSaveButtonState {
  if (item.libraryState === 'saved') return 'saved';
  if (item.libraryState === 'trash') return 'restore';
  return item.readwiseNodeId ? 'in_library' : 'save';
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Loads one post and marks it read when it opens. The same post component reads in the
 * Feed view and in place in the main workspace.
 */
export function useFeedArticle(itemId: string | null) {
  const revision = useFeedDataRevision();
  const [item, setItem] = useState<FeedItemWithLibraryMatch | null>(null);
  useEffect(() => {
    const repository = getFeedRepository();
    if (!repository || !itemId) {
      setItem(null);
      return;
    }
    let active = true;
    repository.getItem(itemId).then((next) => {
      if (active) setItem(next);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [itemId, revision]);
  useEffect(() => {
    if (!itemId) return;
    const repository = getFeedRepository();
    // Opening a post is reading it; the list keeps it in place until the filter changes.
    void repository?.setState('read', [itemId], true).then((changed) => {
      if (changed.length > 0) notifyFeedDataChanged();
    }).catch(() => undefined);
  }, [itemId]);
  return item;
}

export function useFeedArticleCommands(t: Translate, onOpenNode: (nodeId: string) => void) {
  const setFlag = useCallback(async (field: 'read' | 'ignored', itemId: string, value: boolean) => {
    const changed = await getFeedRepository()?.setState(field, [itemId], value);
    if (changed?.length) notifyFeedDataChanged();
  }, []);
  const save = useCallback(async (item: FeedItemWithLibraryMatch) => {
    const state = resolveFeedSaveButtonState(item);
    if (state === 'saved') return onOpenNode(item.topicNodeId);
    if (state === 'in_library' && item.readwiseNodeId) return onOpenNode(item.readwiseNodeId);
    try {
      const result = await getFeedRepository()?.saveToLibrary(item.id);
      if (!result) return;
      notifyFeedDataChanged();
      if (result.status === 'created') showAppRuntimeNotice(t('desktop.feed.savedNotice'), 'success');
      else if (result.status === 'restored') showAppRuntimeNotice(t('desktop.feed.restoredNotice'), 'success');
      else {
        if (result.status === 'already_in_library') showAppRuntimeNotice(t('desktop.feed.inLibraryNotice'), 'info');
        onOpenNode(result.nodeId);
      }
    } catch (error) {
      showAppRuntimeNotice(errorMessage(error).includes('inbox_unavailable')
        ? t('desktop.feed.inboxUnavailable')
        : t('desktop.feed.failed', { message: errorMessage(error) }));
    }
  }, [onOpenNode, t]);
  const openOriginal = useCallback((item: FeedItemWithLibraryMatch) => {
    if (item.url) void openExternalUrl(item.url);
  }, []);
  return { openOriginal, save, setFlag };
}
