import { useCallback, useState } from 'react';

import { CompanionFeedArticleView } from './CompanionFeedArticle';
import { CompanionFeedPageFrame } from './CompanionFeedPageFrame';
import type { CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';

/** A post opened from the library search. Reading, saving and marking work as in the Feed; there is no list to step through. */
export function CompanionSearchFeedArticle(props: {
  itemId: string;
  onExit(): void;
  onOpenTopic(nodeId: string): void;
  workspaceSync: CompanionFeedWorkspaceSync | null;
}) {
  const [revision, setRevision] = useState(0);
  const changed = useCallback(() => setRevision((value) => value + 1), []);
  return <CompanionFeedArticleView
    fallbackFrame={(message) => <CompanionFeedPageFrame onBack={props.onExit} title={null}>
      <p role="status" className="py-6 text-companion-text-secondary">{message}</p>
    </CompanionFeedPageFrame>}
    itemId={props.itemId} onChanged={changed} onExit={props.onExit} onNext={null} onPrevious={null}
    onOpenTopic={props.onOpenTopic} revision={revision} workspaceSync={props.workspaceSync} />;
}
