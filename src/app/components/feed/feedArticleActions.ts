import { useCallback, useEffect, useState } from 'react';

import type { FeedFullTextResult, FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import { articleRepairTarget } from '../../../features/webPageRepair/webPageRepairRequest';
import type { Translate } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { openExternalUrl } from '../../../shared/platform/runtimeExternalNavigation';
import { requestAppConfirmation } from '../../../shared/ui/appConfirmation';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { notifyFeedDataChanged, useFeedDataRevision } from './feedViewStore';
import { repairNoticeAction } from './webPageRepairNotice';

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
    void repository?.setRead([itemId], true).then((changed) => {
      if (changed.length > 0) notifyFeedDataChanged();
    }).catch(() => undefined);
  }, [itemId]);
  return item;
}

/**
 * Saving a summary-only post: the computer that fetches its subscription offers
 * to fetch the full text first. Returns whether the post still has only its summary.
 */
async function offerFullTextBeforeSave(item: FeedItemWithLibraryMatch, t: Translate) {
  if (item.contentKind !== 'summary') return false;
  if (!item.fetchedHere || !item.url) return true;
  const fetchFirst = await requestAppConfirmation({
    cancelLabel: t('desktop.feed.fullText.saveSummary'),
    confirmLabel: t('desktop.feed.fullText.fetchAndSave'),
    description: t('desktop.feed.fullText.askDescription'),
    title: t('desktop.feed.fullText.askTitle')
  });
  if (!fetchFirst) return true;
  showAppRuntimeNotice(t('desktop.feed.fullText.fetching'), 'info');
  const result = await getFeedRepository()!.fetchFullText(item.id);
  if (result.status === 'updated') return false;
  // Still saved: the summary is what is there.
  if (result.status !== 'not_longer') showFullTextResult(result, item.url, t);
  return true;
}

export function useFeedArticleCommands(t: Translate, onOpenNode: (nodeId: string) => void) {
  const setRead = useCallback(async (itemId: string, value: boolean) => {
    const changed = await getFeedRepository()?.setRead([itemId], value);
    if (changed?.length) notifyFeedDataChanged();
  }, []);
  const save = useCallback(async (item: FeedItemWithLibraryMatch) => {
    const state = resolveFeedSaveButtonState(item);
    if (state === 'saved') return onOpenNode(item.topicNodeId);
    if (state === 'in_library' && item.readwiseNodeId) return onOpenNode(item.readwiseNodeId);
    try {
      const summaryOnly = state === 'save' ? await offerFullTextBeforeSave(item, t) : false;
      const result = await getFeedRepository()?.saveToLibrary(item.id);
      if (!result) return;
      notifyFeedDataChanged();
      // Saving never leaves Feed; the notice offers the way into the library.
      const open = { label: t('desktop.feed.openInLibrary'), onSelect: () => onOpenNode(result.nodeId) };
      if (result.status === 'created') {
        showAppRuntimeNotice(t(summaryOnly && !item.fetchedHere ? 'desktop.feed.fullText.savedSummary' : 'desktop.feed.savedNotice'), 'success', open);
      }
      else if (result.status === 'restored') showAppRuntimeNotice(t('desktop.feed.restoredNotice'), 'success', open);
      else showAppRuntimeNotice(t('desktop.feed.inLibraryNotice'), 'info', open);
    } catch (error) {
      showAppRuntimeNotice(errorMessage(error).includes('inbox_unavailable')
        ? t('desktop.feed.inboxUnavailable')
        : t('desktop.feed.failed', { message: errorMessage(error) }));
    }
  }, [onOpenNode, t]);
  const openOriginal = useCallback((item: FeedItemWithLibraryMatch) => {
    if (item.url) void openExternalUrl(item.url);
  }, []);
  return { openNode: onOpenNode, openOriginal, save, setRead };
}

/** A result that may come from how the page is read offers to fix it; a site that refuses the request does not. */
function showFullTextResult(result: FeedFullTextResult, url: string | null, t: Translate) {
  const repair = repairNoticeAction(articleRepairTarget(url), t);
  if (result.rule?.status === 'missed') return showAppRuntimeNotice(t('desktop.feed.fullText.ruleMissed'), 'info', repair);
  switch (result.status) {
    case 'updated':
      return showAppRuntimeNotice(t('desktop.feed.fullText.updated'), 'success');
    case 'not_longer':
      return showAppRuntimeNotice(t('desktop.feed.fullText.notLonger'), 'info', repair);
    case 'blocked':
      return showAppRuntimeNotice(t('desktop.feed.fullText.blocked'));
    case 'rate_limited':
      return showAppRuntimeNotice(t('desktop.feed.fullText.rateLimited'));
    case 'not_fetcher':
      return showAppRuntimeNotice(t('desktop.feed.fullText.notFetcher'), 'info');
    default:
      return showAppRuntimeNotice(t('desktop.feed.failed', { message: result.message ?? '' }), 'error', repair);
  }
}

/**
 * Fetches the full article for a post on the computer that fetches its feed.
 * Requests wait their turn per site, so the button stays busy until the answer.
 */
/** Posts already fetched automatically on opening during this run, so reopening one does not ask its site again. */
const openedForFullText = new Set<string>();

/** Opening a summary-only post of a subscription with automatic full text fetches its article. */
export function shouldFetchFullTextOnOpen(item: Pick<FeedItemWithLibraryMatch, 'autoFullText' | 'contentKind' | 'id' | 'url'>) {
  if (!item.autoFullText || item.contentKind !== 'summary' || !item.url || openedForFullText.has(item.id)) return false;
  openedForFullText.add(item.id);
  return true;
}

export function useFeedFullTextFetch(t: Translate) {
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());
  /** `quiet` is the automatic fetch on opening a post: only a longer body shows, nothing else is announced. */
  const fetchFullText = useCallback(async (item: Pick<FeedItemWithLibraryMatch, 'id' | 'url'>, quiet = false) => {
    const repository = getFeedRepository();
    if (!repository) return;
    setBusyIds((current) => new Set(current).add(item.id));
    try {
      const result = await repository.fetchFullText(item.id);
      if (result.status === 'updated') notifyFeedDataChanged();
      if (!quiet) showFullTextResult(result, item.url, t);
    } catch (error) {
      if (!quiet) showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
    } finally {
      setBusyIds((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
    }
  }, [t]);
  return { busyIds, fetchFullText };
}
