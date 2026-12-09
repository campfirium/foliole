import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton } from '../../../shared/ui';

import type { useFeedFullTextFetch } from './feedArticleActions';

/**
 * Under the header of a post that only has its summary: says so and offers the way on, the full
 * text where this computer can fetch it, and always the original page. Failures of the fetch are
 * announced by its notice; this line stays so the original is one click away.
 */
export function FeedSummaryNote({ fullText, item, onOpenOriginal }: {
  fullText: ReturnType<typeof useFeedFullTextFetch>;
  item: FeedItemWithLibraryMatch;
  onOpenOriginal: () => void;
}) {
  const { t } = useLocalization();
  if (item.contentKind !== 'summary' || !item.url) return null;
  const fetching = fullText.busyIds.has(item.id);
  return (
    <div
      className="mx-auto flex w-full max-w-[var(--document-max-width)] items-center gap-3 px-[var(--document-content-inline-padding)] py-1 text-ui-sm text-foreground/60"
      data-testid="feed-summary-note"
    >
      <span className="min-w-0 flex-1 truncate">{t(item.fetchedHere ? 'desktop.feed.summaryNote' : 'desktop.feed.summaryNoteRemote')}</span>
      {item.fetchedHere ? (
        <AppButton disabled={fetching} onClick={() => void fullText.fetchFullText(item)} variant="subtle">
          {fetching ? t('desktop.feed.fullText.fetching') : t('desktop.feed.fullText.fetch')}
        </AppButton>
      ) : null}
      <AppButton onClick={onOpenOriginal} variant="subtle">{t('desktop.feed.openOriginal')}</AppButton>
    </div>
  );
}

