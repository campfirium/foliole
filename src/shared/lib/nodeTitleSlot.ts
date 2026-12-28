import { findLeadingFrontmatter } from '../../../lib/core/markdown/leadingFrontmatter';

export const NODE_TITLE_SLOT_PADDING_TOP = 'calc(var(--editor-space-xs) + var(--editor-space-md) + 2.485em + var(--editor-space-xs))';

export interface NodeTitleSlotNode {
  anchorLink?: unknown;
  id: string;
  kind: string;
  parentNodeId: string | null;
  specialKind?: string;
}

export function hasVisibleTitleHeading(content: string) {
  const visibleStart = content.slice(findOpeningLineFrom(content));
  return visibleStart.startsWith('# ') || visibleStart.startsWith('**# ');
}

/** Offset of the first line with text, past a leading YAML block and the blank lines that often follow it. */
export function findOpeningLineFrom(content: string) {
  const bodyStart = findLeadingFrontmatter(content)?.bodyStart ?? 0;
  const blankLines = /^(?:[ \t]*\r?\n)*/.exec(content.slice(bodyStart));
  return bodyStart + (blankLines?.[0].length ?? 0);
}

export function shouldReserveNodeTitleSlot<T extends NodeTitleSlotNode>(
  args: {
    content: string;
    node: T | undefined;
    nodesById: Record<string, T>;
    isPrimaryTopic?: (node: T, nodesById: Record<string, T>) => boolean;
  }
) {
  if (!args.node || hasVisibleTitleHeading(args.content)) {
    return false;
  }
  return true;
}
