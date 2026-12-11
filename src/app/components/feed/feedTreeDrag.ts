import { type DragEvent as ReactDragEvent, useState } from 'react';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { patchSubscription } from './feedSubscriptionActions';

/** Where a Feed tree row takes a dropped subscription: a group name, or null for no group. */
interface FeedTreeDragRow {
  /** The folder row that stands for the group, as opposed to a subscription filed in it. */
  folder?: boolean;
  group: string | null;
  /** Only a local subscription can be dragged. */
  source?: FeedSubscription;
}

/**
 * Dragging a subscription onto a group, or onto a row inside one, files it there; the tree's top row and the
 * ungrouped subscriptions take it out of its group. The target group's folder row is what lights up.
 */
export function useFeedTreeDrag() {
  const t = useTranslation();
  const [source, setSource] = useState<FeedSubscription | null>(null);
  const [target, setTarget] = useState<{ group: string | null } | null>(null);
  const reset = () => {
    setSource(null);
    setTarget(null);
  };
  const accepts = (group: string | null) => source !== null && (source.groupName ?? null) !== group;

  return ({ folder, group, source: rowSource }: FeedTreeDragRow) => {
    const isTarget = Boolean(folder) && target !== null && target.group === group;
    return {
      dropIntent: isTarget ? 'child' as const : null,
      isDragDisabled: !rowSource,
      isDropTarget: isTarget,
      onDragEnd: reset,
      ...(rowSource ? {
        onDragStart: (_id: string, event: ReactDragEvent<HTMLElement>) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('application/x-foliole-feed', rowSource.id);
          setSource(rowSource);
        }
      } : {}),
      onDragOver: (_id: string, event: ReactDragEvent<HTMLElement>) => {
        if (!accepts(group)) {
          setTarget(null);
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (target?.group !== group) setTarget({ group });
      },
      onDragLeave: (_id: string, event: ReactDragEvent<HTMLElement>) => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setTarget(null);
      },
      onDrop: (_id: string, event: ReactDragEvent<HTMLElement>) => {
        if (!source || !accepts(group)) return;
        event.preventDefault();
        const id = source.id;
        reset();
        void patchSubscription(id, { groupName: group })
          .catch((error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })));
      }
    };
  };
}
