import { BookmarkCheck, BookmarkPlus, Circle, CircleCheck, EyeOff, ExternalLink, Library, LoaderCircle, ScrollText, Undo2 } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { MarkdownEditor } from '../../../features/editor/components/MarkdownEditor';
import { useAppearanceSettings } from '../../../features/settings/context/AppearanceSettingsProvider';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppIconButton } from '../../../shared/ui';

import { resolveFeedSaveButtonState, shouldFetchFullTextOnOpen, type FeedSaveButtonState, useFeedFullTextFetch } from './feedArticleActions';
import { useFeedReadingProgress } from './useFeedReadingProgress';

export interface FeedArticleReaderProps {
  item: FeedItemWithLibraryMatch;
  onEditorReady?: (adapter: EditorAdapter | null) => void;
  onOpenOriginal: () => void;
  onSave: () => void;
  onToggleIgnored: () => void;
  onToggleRead: () => void;
  /** Extra controls on the left of the header, e.g. a close button in the main workspace. */
  leading?: ReactNode;
}

export const SAVE_LABEL_KEYS = {
  in_library: 'desktop.feed.inLibrary',
  restore: 'desktop.feed.restore',
  save: 'desktop.feed.save',
  saved: 'desktop.feed.saved'
} as const satisfies Record<FeedSaveButtonState, string>;

export const SAVE_ICONS: Record<FeedSaveButtonState, ReactNode> = {
  in_library: <Library aria-hidden="true" size={15} strokeWidth={1.8} />,
  restore: <Undo2 aria-hidden="true" size={15} strokeWidth={1.8} />,
  save: <BookmarkPlus aria-hidden="true" size={15} strokeWidth={1.8} />,
  saved: <BookmarkCheck aria-hidden="true" size={15} strokeWidth={1.8} />
};

/** One post, read-only, with its Feed actions. Shared by the Feed view and the main workspace. */
export function FeedArticleReader({ item, leading, onEditorReady, onOpenOriginal, onSave, onToggleIgnored, onToggleRead }: FeedArticleReaderProps) {
  const { locale, t } = useLocalization();
  const { editorAppearanceKey } = useAppearanceSettings();
  const saveState = resolveFeedSaveButtonState(item);
  const handleEditorReady = useFeedReadingProgress(item, onEditorReady);
  const meta = feedArticleMeta(item, locale, t);
  return (
    <article className="flex h-full min-h-0 flex-col" data-feed-article={item.id} data-testid="feed-article-reader">
      <header className="flex min-h-[var(--workspace-top-toolbar-height)] items-center gap-1 border-b border-foreground/[0.06] px-3">
        {leading}
        <p className="min-w-0 flex-1 truncate text-ui-sm text-foreground/55">{meta}</p>
        <AppIconButton
          aria-pressed={item.isRead}
          icon={item.isRead ? <CircleCheck aria-hidden="true" size={15} strokeWidth={1.8} /> : <Circle aria-hidden="true" size={15} strokeWidth={1.8} />}
          label={item.isRead ? t('desktop.feed.markUnread') : t('desktop.feed.markRead')}
          onClick={onToggleRead}
        />
        <AppIconButton
          aria-pressed={item.isIgnored}
          icon={<EyeOff aria-hidden="true" size={15} strokeWidth={1.8} />}
          label={item.isIgnored ? t('desktop.feed.unignore') : t('desktop.feed.ignore')}
          onClick={onToggleIgnored}
        />
        <FeedFullTextButton item={item} />
        {item.url ? (
          <AppIconButton
            icon={<ExternalLink aria-hidden="true" size={15} strokeWidth={1.8} />}
            label={t('desktop.feed.openOriginal')}
            onClick={onOpenOriginal}
          />
        ) : null}
        <AppButton
          active={saveState !== 'save'}
          className="ml-1 gap-1.5"
          data-feed-save-state={saveState}
          onClick={onSave}
          variant={saveState === 'save' ? 'emphasis' : 'subtle'}
        >
          {SAVE_ICONS[saveState]}
          <span>{t(SAVE_LABEL_KEYS[saveState])}</span>
        </AppButton>
      </header>
      <div className="min-h-0 flex-1">
        <MarkdownEditor
          className="h-full"
          key={`feed-article-${editorAppearanceKey}-${item.id}`}
          nodeId={null}
          onChange={() => undefined}
          onReady={handleEditorReady}
          readOnly
          value={formatFeedReaderMarkdown(item)}
        />
      </div>
    </article>
  );
}

/** Fetches the full article on the computer that fetches the post's subscription; automatic ones fetch on opening. */
function FeedFullTextButton({ item }: { item: FeedItemWithLibraryMatch }) {
  const { t } = useLocalization();
  const { busyIds, fetchFullText } = useFeedFullTextFetch(t);
  const fetching = busyIds.has(item.id);
  // Once per opened post: later updates of the same post do not ask its site again.
  useEffect(() => {
    if (shouldFetchFullTextOnOpen(item)) void fetchFullText(item, true);
  }, [fetchFullText, item]);
  if (!item.fetchedHere || !item.url) return null;
  return (
    <AppIconButton
      data-testid="feed-fetch-full-text"
      disabled={fetching}
      icon={fetching
        ? <LoaderCircle aria-hidden="true" className="animate-spin" size={15} strokeWidth={1.8} />
        : <ScrollText aria-hidden="true" size={15} strokeWidth={1.8} />}
      label={fetching ? t('desktop.feed.fullText.fetching') : t('desktop.feed.fullText.fetch')}
      onClick={() => void fetchFullText(item)}
    />
  );
}

export function feedArticleMeta(item: FeedItemWithLibraryMatch, locale: string, t: Translate) {
  return [
    item.siteName,
    item.author,
    formatFeedDate(item.publishedAt ?? item.fetchedAt, locale),
    item.wordCount > 0 ? t('desktop.feed.readingTime', { count: Math.max(1, Math.round(item.wordCount / 250)) }) : null,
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
