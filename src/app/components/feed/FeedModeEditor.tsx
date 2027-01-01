import { useRef } from 'react';

import { formatFeedTopicContent } from '../../../../lib/core/feed/feedTopicContent';
import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useAppearanceSettings } from '../../../features/settings/context/AppearanceSettingsProvider';
import { READER_END_CUSHION_PADDING } from '../documentPanelSectionModel';
import { LazyLinkPanelStack } from '../LazyLinkPanelStack';
import { MarkdownEditorWithContextMenu } from '../MarkdownEditorWithContextMenu';
import { useExternalLinkPanels } from '../useExternalLinkPanels';

import type { useFeedLibraryTopic } from './useFeedLibraryTopic';

interface FeedModeEditorProps {
  item: FeedItemWithLibraryMatch;
  onReady: (adapter: EditorAdapter | null) => void;
  topic: ReturnType<typeof useFeedLibraryTopic>;
}

/**
 * The post's text: its library Topic when it has one, otherwise the Feed text under its title and
 * meta line. Links in it open the same previews as links in the library.
 */
export function FeedModeEditor({ item, onReady, topic }: FeedModeEditorProps) {
  const { editorAppearanceKey, feedFrontmatterMetaFields } = useAppearanceSettings();
  const { handleCloseExternalLink, handleLinkPanelStateChange, handleOpenExternalLink, linkPanels } = useExternalLinkPanels();
  const contentAreaRef = useRef<HTMLDivElement>(null);
  // Both Feed editors are remounted when the Feed field list changes.
  const appearanceKey = `${editorAppearanceKey}-${feedFrontmatterMetaFields}`;
  const sharedProps = {
    article: true,
    className: 'h-full',
    contentPaddingBottom: READER_END_CUSHION_PADDING,
    frontmatterMetaFields: feedFrontmatterMetaFields,
    menuTitle: item.title,
    onChange: () => undefined,
    onOpenExternalLink: handleOpenExternalLink,
    onReady,
    readOnly: true
  };
  return (
    <div className="h-full" ref={contentAreaRef}>
      {topic.kind === 'loading' ? null : topic.kind === 'topic' ? (
        <MarkdownEditorWithContextMenu
          {...sharedProps}
          key={`feed-topic-${appearanceKey}-${item.id}-${topic.nodeId}`}
          nodeId={topic.nodeId}
          textAnchorDecorations={topic.decorations}
          value={topic.content}
        />
      ) : (
        <MarkdownEditorWithContextMenu
          {...sharedProps}
          key={`feed-article-${appearanceKey}-${item.id}`}
          nodeId={null}
          value={formatFeedTopicContent(item)}
        />
      )}
      <LazyLinkPanelStack
        anchorRootRef={contentAreaRef}
        onClose={handleCloseExternalLink}
        onStateChange={handleLinkPanelStateChange}
        panels={linkPanels}
      />
    </div>
  );
}
