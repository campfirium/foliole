import { Bookmark, BookmarkCheck, Library, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { Translate } from '../../../shared/localization/LocalizationProvider';

import type { FeedSaveButtonState } from './feedArticleActions';

export const SAVE_LABEL_KEYS = {
  in_library: 'desktop.feed.inLibrary',
  restore: 'desktop.feed.restore',
  save: 'desktop.feed.save',
  saved: 'desktop.feed.saved'
} as const satisfies Record<FeedSaveButtonState, string>;

export const SAVE_ICONS: Record<FeedSaveButtonState, ReactNode> = {
  in_library: <Library aria-hidden="true" size={15} strokeWidth={1.8} />,
  restore: <Undo2 aria-hidden="true" size={15} strokeWidth={1.8} />,
  save: <Bookmark aria-hidden="true" size={15} strokeWidth={1.8} />,
  saved: <BookmarkCheck aria-hidden="true" size={15} strokeWidth={1.8} />
};

export function feedArticleMeta(item: FeedItemWithLibraryMatch, locale: string, t: Translate) {
  const site = item.siteName?.trim() || null;
  const author = item.author?.trim() || null;
  return [
    site,
    author && author !== site ? author : null,
    formatFeedDate(item.publishedAt ?? item.fetchedAt, locale),
    item.contentKind === 'summary' ? t('desktop.feed.summaryOnly') : null
  ].filter(Boolean).join(' · ');
}

export function formatFeedReaderMarkdown(item: Pick<FeedItemWithLibraryMatch, 'content' | 'title'>) {
  return `# ${item.title}\n\n${item.content}`;
}

export function formatFeedDate(value: string | null, locale: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}
