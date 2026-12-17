import { bodyPartPrefix } from '../../../../lib/core/database/bodyPartitionIdentity';
import { replaceWikiLinksWithDisplayText, wikiLinkPointsAtTopic } from '../../../../lib/core/markdown/wikiLinkText';
import { getStoredAppLocale } from '../../../shared/localization/appLanguage';
import { translate } from '../../../shared/localization/translations';

import type { Node } from './nodeTypes';

const WIKI_LINK_PATTERN = /(?<!!)\[\[([^\]\n]+)\]\]/g;

export interface WikiLinkMatch {
  from: number;
  to: number;
  title: string;
}

export interface BacklinkItem {
  sourceNodeId: string;
  sourceTitle: string;
  context: string;
  matchCount: number;
}

function normalizeTitle(value: string) {
  return value.trim().toLocaleLowerCase();
}

function untitledLabel() {
  return translate(getStoredAppLocale(), 'desktop.search.context.untitled');
}

function normalizeContextLine(line: string) {
  return line.replace(/\s+/g, ' ').trim();
}

function buildBacklinkContext(content: string, matchIndex: number) {
  const lineStart = content.lastIndexOf('\n', matchIndex - 1) + 1;
  const lineEndIndex = content.indexOf('\n', matchIndex);
  const lineEnd = lineEndIndex >= 0 ? lineEndIndex : content.length;
  const normalized = normalizeContextLine(replaceWikiLinksWithDisplayText(content.slice(lineStart, lineEnd)));
  if (normalized.length <= 140) {
    return normalized;
  }
  return `${normalized.slice(0, 137).trimEnd()}...`;
}

export function collectWikiLinkMatches(content: string): WikiLinkMatch[] {
  const matches: WikiLinkMatch[] = [];
  let match = WIKI_LINK_PATTERN.exec(content);
  while (match) {
    const title = (match[1] ?? '').trim();
    if (title) {
      matches.push({
        from: match.index,
        to: match.index + (match[0]?.length ?? 0),
        title
      });
    }
    match = WIKI_LINK_PATTERN.exec(content);
  }
  WIKI_LINK_PATTERN.lastIndex = 0;
  return matches;
}

export function readInternalLinkNodeId(title: string) {
  return /^node-id:([a-z0-9:-]+)$/iu.exec(title.trim())?.[1];
}

export function resolveInternalLinkTargetId(args: {
  title: string;
  nodeOrder: string[];
  nodesById: Record<string, Node>;
  trashedNodeIds: string[];
}) {
  const target = readInternalLinkNodeId(args.title);
  if (target) return args.nodesById[target] && !args.trashedNodeIds.includes(target) ? target : null;
  const normalizedTitle = normalizeTitle(args.title);
  if (!normalizedTitle) {
    return null;
  }
  const trashedIds = new Set(args.trashedNodeIds);
  for (const nodeId of args.nodeOrder) {
    if (trashedIds.has(nodeId)) {
      continue;
    }
    const node = args.nodesById[nodeId];
    if (!node) {
      continue;
    }
    if (normalizeTitle(node.title) === normalizedTitle) {
      return node.id;
    }
  }
  return null;
}

export type InternalLinkResolution =
  | { status: 'found'; nodeId: string }
  | { status: 'deleted' }
  | { status: 'missing' };

interface LinkSnapshot {
  nodeOrder: string[];
  nodesById: Record<string, Node>;
  trashedNodeIds: string[];
}

function isBodyEmpty(node: Node) {
  if (node.hasContent !== undefined) return !node.hasContent;
  if (node.bodyStatus !== undefined) return node.bodyStatus === 'empty';
  return node.content.trim() === '';
}

// An oversized chapter keeps its own ID but an empty body; its text lives in the parts below it.
function firstLiveBodyPartId(nodeId: string, snapshot: LinkSnapshot) {
  const prefix = bodyPartPrefix(nodeId);
  const trashed = new Set(snapshot.trashedNodeIds);
  const slots = new Map<string, string>();
  for (const id of Object.keys(snapshot.nodesById)) {
    if (!id.startsWith(prefix) || !/^\d{12}(?:-\d{12})?$/u.test(id.slice(prefix.length))) continue;
    const slot = id.slice(0, prefix.length + 12);
    if ((slots.get(slot) ?? '') < id) slots.set(slot, id);
  }
  for (const slot of [...slots.keys()].sort()) {
    const part = snapshot.nodesById[slots.get(slot) as string];
    if (part && part.parentNodeId === nodeId && !trashed.has(part.id)) return part.id;
  }
  return null;
}

/** Resolves a clicked `[[...]]` link: a deleted `node-id:` target is reported, a missing title is left to the caller. */
export function resolveInternalLink(args: LinkSnapshot & { title: string }): InternalLinkResolution {
  const targetId = resolveInternalLinkTargetId(args);
  if (!targetId) return readInternalLinkNodeId(args.title) ? { status: 'deleted' } : { status: 'missing' };
  const target = args.nodesById[targetId];
  const part = readInternalLinkNodeId(args.title) && target && isBodyEmpty(target)
    ? firstLiveBodyPartId(targetId, args) : null;
  return { status: 'found', nodeId: part ?? targetId };
}

export function collectBacklinks(args: {
  targetNodeId: string;
  nodeOrder: string[];
  nodesById: Record<string, Node>;
  trashedNodeIds: string[];
}) {
  const targetNode = args.nodesById[args.targetNodeId];
  const normalizedTargetTitle = normalizeTitle(targetNode?.title ?? '');
  if (!targetNode) {
    return [];
  }

  const backlinks: BacklinkItem[] = [];
  const trashedIds = new Set(args.trashedNodeIds);

  for (const nodeId of args.nodeOrder) {
    if (nodeId === args.targetNodeId || trashedIds.has(nodeId)) {
      continue;
    }
    const node = args.nodesById[nodeId];
    if (!node) {
      continue;
    }
    const matches = collectWikiLinkMatches(node.content);
    const matchedLinks = matches.filter((match) => wikiLinkPointsAtTopic(match.title, targetNode.id, normalizedTargetTitle));
    if (matchedLinks.length === 0) {
      continue;
    }
    const firstMatch = matchedLinks[0];
    if (!firstMatch) {
      continue;
    }
    backlinks.push({
      sourceNodeId: node.id,
      sourceTitle: node.title.trim() || untitledLabel(),
      context: buildBacklinkContext(node.content, firstMatch.from) || node.title.trim() || untitledLabel(),
      matchCount: matchedLinks.length
    });
  }

  return backlinks;
}
