import { useEffect, useRef, useState, type ReactNode } from 'react';

import { FeedLibrarySaveError } from '../../lib/core/feed/feedLibrarySave';
import type { FeedItem } from '../../lib/core/feed/feedStore';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { saveCompanionFeedItem, setCompanionFeedItemsRead } from '../shared/platform/companion/runtime/companionFeed';

import {
  CompanionFeedArticleHeader,
  CompanionFeedReaderBar,
  CompanionFeedReaderTopBar,
  type CompanionFeedReadingPosition
} from './CompanionFeedReaderChrome';
import { FeedTopicReader, useFeedTopicArticle, type CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';
import { UnsavedFeedReader } from './CompanionFeedUnsavedReader';
import { CompanionNodeLinkProvider } from './CompanionNodeLinks';
import type { CompanionReadingPageChrome } from './companionReadableArticleProps';
import { useCompanionFeedReadingScope } from './companionReadingScope';
import { useCompanionFeedItem, useCompanionFeedSources } from './useCompanionFeed';

type ArticleProps = {
  fallbackFrame: (message: string) => ReactNode;
  itemId: string;
  onChanged(): void;
  onExit(): void;
  /** Absent for the first post of the list the reader came from. */
  onPrevious: (() => void) | null;
  /** Absent for the last post of the list the reader came from. */
  onNext: (() => void) | null;
  onOpenTopic(nodeId: string): void;
  revision: number;
  workspaceSync: CompanionFeedWorkspaceSync | null;
};

/** A post's body is read-only on the phone, so its links always open. */
const neverEditing = () => false;

export function CompanionFeedArticleView(props: ArticleProps) {
  const t = useTranslation();
  const appearanceReady = useCompanionFeedReadingScope();
  const item = useCompanionFeedItem(props.itemId, props.revision);
  const { itemId, onChanged } = props;
  useEffect(() => {
    void setCompanionFeedItemsRead([itemId], true).then((changed) => { if (changed.length > 0) onChanged(); });
  }, [itemId, onChanged]);
  if (!appearanceReady || item === undefined) {
    return <FeedArticleLoading fallback={() => props.fallbackFrame(t('companion.search.loading'))} />;
  }
  if (item === null) return <>{props.fallbackFrame(t('companion.search.unavailable'))}</>;
  return <CompanionNodeLinkProvider isEditing={neverEditing} onOpenNode={props.onOpenTopic}
    snapshot={props.workspaceSync?.state.workspace_snapshot}>
    <FeedArticle key={item.id} {...props} item={item} />
  </CompanionNodeLinkProvider>;
}

const LOADING_NOTICE_DELAY_MS = 600;

/** A post usually loads within a few frames: stay blank, and only a slow one gets a page with a way back. */
function FeedArticleLoading(props: { fallback(): ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), LOADING_NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (slow) return <>{props.fallback()}</>;
  return <div aria-busy="true" className="fixed inset-0 bg-companion-base"
    style={{ zIndex: 'calc(var(--z-workspace-overlay) + 1)' }} />;
}

/** One post. Saving it keeps this page's bars, header and position while the text becomes the library Topic. */
function FeedArticle(props: ArticleProps & { item: FeedItem }) {
  const { item, onChanged, workspaceSync } = props;
  const topic = useFeedTopicArticle(workspaceSync, item.libraryState === 'saved' ? item.topicNodeId : null);
  const sources = useCompanionFeedSources(props.revision);
  const position = useRef<CompanionFeedReadingPosition>({ top: 0 }).current;
  const { save, saving, message } = useFeedArticleSave(item, onChanged);
  const toggleRead = () => void setCompanionFeedItemsRead([item.id], !item.isRead).then(onChanged);
  const pageChrome: CompanionReadingPageChrome = {
    leading: <CompanionFeedArticleHeader item={item} position={position}
      sourceTitle={sources?.find((source) => source.id === item.sourceId)?.title} />,
    render: (controls) => <CompanionFeedReaderTopBar controls={controls} item={item} onExit={props.onExit} onToggleRead={toggleRead} />
  };
  const renderBar = (notice: string | null) => <CompanionFeedReaderBar item={item} saving={saving} status={notice ?? message}
    onPrevious={props.onPrevious} onNext={props.onNext} onExit={props.onExit} onSave={save} onOpenInLibrary={() => props.onOpenTopic(item.topicNodeId)} />;
  if (topic && workspaceSync) {
    return <FeedTopicReader key={topic.nodeId} article={topic} footer={renderBar(null)} pageChrome={pageChrome}
      onExit={props.onExit} workspaceSync={workspaceSync} />;
  }
  return <UnsavedFeedReader item={item} renderFooter={renderBar} pageChrome={pageChrome} onChanged={onChanged}
    onExit={props.onExit} workspaceSync={workspaceSync} />;
}

function useFeedArticleSave(item: FeedItem, onChanged: () => void) {
  const t = useTranslation();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const result = await saveCompanionFeedItem(item.id);
      // A copy that came from elsewhere keeps its own Topic, so the button cannot show it as saved.
      if (result.status === 'already_in_library') setMessage(t('desktop.feed.inLibraryNotice'));
      onChanged();
    } catch (error) {
      setMessage(error instanceof FeedLibrarySaveError ? t('desktop.feed.inboxUnavailable')
        : t('desktop.feed.failed', { message: error instanceof Error ? error.message : String(error) }));
    } finally {
      setSaving(false);
    }
  };
  return { message, save: () => void save(), saving };
}
