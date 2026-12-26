import { Fragment, useState, type RefObject } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { isFsrsReviewItemNode } from '../../features/review/model/reviewItemKind';
import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';
import {
  inspectorListDividerLineClassName,
  inspectorListInsetClassName,
  inspectorListInsetPaddingClassName,
  inspectorListMetaClassName,
  inspectorListTitleClassName,
  shouldVirtualizeList,
  VirtualListSurface
} from '../../shared/ui';

// QueueRow's min-h-10.
const QUEUE_ROW_HEIGHT_PX = 40;
// The divider's h-px with my-3 on both sides.
const QUEUE_DIVIDER_HEIGHT_PX = 25;
const getQueueRowKey = (nodeId: string) => nodeId;

export function buildDisplayQueueNodeIds(queueNodeIds: string[], currentNodeId: string | null) {
  const currentIndex = currentNodeId ? queueNodeIds.indexOf(currentNodeId) : -1;
  if (currentIndex <= 0) {
    return queueNodeIds;
  }
  return [...queueNodeIds.slice(currentIndex), ...queueNodeIds.slice(0, currentIndex)];
}

function getQueueItemTitle(node: Node | undefined, t: Translate) {
  if (!node) {
    return t('desktop.rightPanel.flow.missingTopic');
  }
  const title = node.title.trim();
  if (title.length > 0) {
    return title;
  }
  return t('desktop.rightPanel.flow.untitledTopic');
}

function QueueKindIcon({ kind }: { kind: 'item' | 'topic' }) {
  if (kind === 'item') {
    return (
      <svg aria-hidden="true" className="size-4 text-foreground/35" fill="none" focusable="false" viewBox="0 0 16 16">
        <polygon points="8,2.8 13.2,8 8,13.2 2.8,8" stroke="currentColor" strokeWidth="1.25" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="size-4 text-foreground/35" fill="none" focusable="false" viewBox="0 0 16 16">
      <polygon points="8,2.2 13.1,5.1 13.1,10.9 8,13.8 2.9,10.9 2.9,5.1" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

function QueueRow(props: {
  listPosition?: { position: number; size: number } | undefined;
  onFocusRow?: ((nodeId: string) => void) | undefined;
  node: Node;
  nodeId: string;
  onSelectNode: (nodeId: string) => void;
}) {
  const t = useTranslation();
  const kind = isFsrsReviewItemNode(props.node) ? 'item' : 'topic';
  return (
    <li
      {...(props.listPosition ? { 'aria-posinset': props.listPosition.position, 'aria-setsize': props.listPosition.size, role: 'listitem' } : {})}
      onFocus={() => props.onFocusRow?.(props.nodeId)}
      className={`grid min-h-10 grid-cols-[1rem_minmax(0,1fr)] items-center gap-x-1 py-1.5 hover:bg-[var(--app-inspector-list-row-hover-bg)] ${inspectorListInsetPaddingClassName}`}>
      <QueueKindIcon kind={kind} />
      <button
        className={`${inspectorListTitleClassName} truncate text-left font-normal text-foreground/82 underline-offset-2 hover:text-foreground hover:underline focus:outline-none `}
        onClick={() => props.onSelectNode(props.nodeId)}
        type="button"
      >
        {getQueueItemTitle(props.node, t)}
      </button>
    </li>
  );
}

function FlowSectionHeading({
  heading,
  showDivider
}: {
  heading?: string | undefined;
  showDivider: boolean;
}) {
  if (!heading) {
    return showDivider ? <li className={`${inspectorListInsetClassName} my-3 h-px list-none ${inspectorListDividerLineClassName}`} role="presentation" /> : null;
  }
  return (
    <li className={`flex list-none items-center gap-2 pb-2 ${showDivider ? 'pt-3' : 'pt-0'} ${inspectorListInsetPaddingClassName} ${inspectorListMetaClassName}`}>
      <span aria-hidden="true" className={`h-px min-w-4 flex-1 ${inspectorListDividerLineClassName}`} />
      <span className="shrink-0 text-foreground/45">{heading}</span>
      <span aria-hidden="true" className={`h-px min-w-4 flex-1 ${inspectorListDividerLineClassName}`} />
    </li>
  );
}

export function FlowSection(props: {
  heading?: string | undefined;
  /** The row that starts after a divider line. */
  dividerIndex?: number | undefined;
  nodeIds: string[];
  nodesById: Record<string, Node>;
  onSelectNode: (nodeId: string) => void;
  scrollElementRef?: RefObject<HTMLElement | null> | undefined;
  showDivider: boolean;
}) {
  // The focused row stays mounted wherever a long list is scrolled.
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  if (props.nodeIds.length === 0) {
    return null;
  }
  // Wrappers around windowed rows hide the native list position, so the rows state it themselves.
  const isWindowed = Boolean(props.scrollElementRef) && shouldVirtualizeList(props.nodeIds.length);
  const renderRow = (nodeId: string, index: number) => (
    <Fragment key={nodeId}>
      {index === props.dividerIndex ? <FlowSectionHeading showDivider /> : null}
      <QueueRow
        listPosition={isWindowed ? { position: index + 1, size: props.nodeIds.length } : undefined}
        node={props.nodesById[nodeId]!}
        nodeId={nodeId}
        onFocusRow={setFocusedNodeId}
        onSelectNode={props.onSelectNode}
      />
    </Fragment>
  );
  return (
    <>
      <FlowSectionHeading heading={props.heading} showDivider={props.showDivider} />
      {props.scrollElementRef ? (
        <VirtualListSurface
          accountForOffset
          autoScroll={false}
          estimateSize={index => QUEUE_ROW_HEIGHT_PX + (index === props.dividerIndex ? QUEUE_DIVIDER_HEIGHT_PX : 0)}
          getItemKey={getQueueRowKey}
          items={props.nodeIds}
          pinnedItemKey={focusedNodeId}
          renderItem={(nodeId, meta) => renderRow(nodeId, meta.index)}
          scrollElementRef={props.scrollElementRef}
        />
      ) : props.nodeIds.map(renderRow)}
    </>
  );
}
