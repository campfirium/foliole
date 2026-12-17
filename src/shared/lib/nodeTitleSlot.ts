import { findLeadingFrontmatter } from '../../../lib/core/markdown/leadingFrontmatter';

export const NODE_TITLE_SLOT_PADDING_TOP = 'calc(var(--editor-space-xs) + var(--editor-space-md) + 2.485em + var(--editor-space-xs))';

export interface NodeTitleSlotNode {
  anchorLink?: unknown;
  id: string;
  kind: string;
  parentNodeId: string | null;
  specialKind?: string;
}

export function hasVisibleTitleHeading(content: string, _hideTitleHeading: boolean) {
  void _hideTitleHeading;
  const visibleStart = resolveVisibleContentStart(content);
  return visibleStart.startsWith('# ') || visibleStart.startsWith('**# ');
}

function resolveVisibleContentStart(content: string) {
  const block = findLeadingFrontmatter(content);
  return block ? content.slice(block.bodyStart).replace(/\r\n?/g, '\n').trimStart() : content;
}

export function shouldReserveNodeTitleSlot<T extends NodeTitleSlotNode>(
  args: {
    content: string;
    hideTitleHeading: boolean;
    node: T | undefined;
    nodesById: Record<string, T>;
    isPrimaryTopic?: (node: T, nodesById: Record<string, T>) => boolean;
  }
) {
  if (!args.node || hasVisibleTitleHeading(args.content, args.hideTitleHeading)) {
    return false;
  }
  return true;
}
