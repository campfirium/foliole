import type { ReactNode } from 'react';

import { projectMarkdownDisplayText } from '../../features/nodes/model/nodeListLabelProjection';
import type { WorkspaceListNode } from '../../features/nodes/model/workspaceListNode';
import { getStoredAppLocale } from '../../shared/localization/appLanguage';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import { resolveNodeDisplayTitle } from '../../shared/localization/systemEntryNames';
import type { RuntimeNodeSourceDetails } from '../../shared/platform/nodeSourceRuntimeRepository';
import { appFloatingMetaBadgeClassName } from '../../shared/ui';

import type { WorkspaceSearchResult } from './workspaceSearch';

function normalizeQuery(query: string, project: boolean) {
  const displayQuery = project ? projectMarkdownDisplayText(query) : query;
  return displayQuery.trim().toLocaleLowerCase();
}

function buildSegments(text: string, query: string, project: boolean) {
  const normalizedQuery = normalizeQuery(query, project);
  if (!normalizedQuery) {
    return [{ matched: false, text }];
  }
  const normalizedText = text.toLocaleLowerCase();
  const segments: Array<{ matched: boolean; text: string }> = [];
  let cursor = 0;
  while (cursor < text.length) {
    const matchIndex = normalizedText.indexOf(normalizedQuery, cursor);
    if (matchIndex < 0) {
      segments.push({ matched: false, text: text.slice(cursor) });
      break;
    }
    if (matchIndex > cursor) {
      segments.push({ matched: false, text: text.slice(cursor, matchIndex) });
    }
    const nextCursor = matchIndex + normalizedQuery.length;
    segments.push({ matched: true, text: text.slice(matchIndex, nextCursor) });
    cursor = nextCursor;
  }
  return segments.filter((segment) => segment.text.length > 0);
}

export function renderSearchResultText(text: string, query: string, options?: { project?: boolean }) {
  const project = options?.project !== false;
  const displayText = project ? projectMarkdownDisplayText(text) : text;
  return buildSegments(displayText, query, project).map((segment, index) =>
    segment.matched ? (
      <span
        className="font-semibold"
        key={`${segment.text}-${index}`}
        style={{ color: 'var(--role-accent)' }}
      >
        {segment.text}
      </span>
    ) : (
      <span key={`${segment.text}-${index}`}>{segment.text}</span>
    )
  );
}

function buildAncestorTitles(
  nodeId: string,
  nodesById: Record<string, WorkspaceListNode | undefined>,
  t: Translate
) {
  const titles: string[] = [];
  let currentNode = nodesById[nodeId];
  while (currentNode?.parentNodeId) {
    const parentNode = nodesById[currentNode.parentNodeId];
    if (!parentNode) {
      break;
    }
    titles.unshift(
      resolveNodeDisplayTitle(getStoredAppLocale(), parentNode.id, parentNode.title).trim()
      || t('desktop.search.context.untitled')
    );
    currentNode = parentNode;
  }
  return titles;
}

export function resolveSearchResultPathLabel(
  result: WorkspaceSearchResult,
  nodesById: Record<string, WorkspaceListNode | undefined>,
  t: Translate
) {
  if (result.kind === 'removed' && result.removedMatch) {
    return result.removedMatch.entry.sourcePath;
  }
  if (result.kind === 'external' && result.externalMatch) {
    return result.externalMatch.relativePath;
  }
  if (result.kind === 'feed') return result.feedMatch?.siteName ?? null;
  const titles = buildAncestorTitles(result.id, nodesById, t);
  return titles.length > 0 ? titles.join(' / ') : null;
}

export function resolveSearchResultContext(result: WorkspaceSearchResult) {
  if (result.kind === 'node') {
    return projectMarkdownDisplayText(result.excerpt);
  }
  return result.excerpt;
}

export function resolveSearchResultNodeBadge(
  result: WorkspaceSearchResult,
  nodesById: Record<string, WorkspaceListNode | undefined>,
  t: Translate
) {
  if (result.kind === 'external') {
    return t('desktop.search.badge.external');
  }
  if (result.kind === 'feed') return t('desktop.search.badge.feed');
  if (result.isTrashed) return t('desktop.search.badge.trash');
  if (result.kind === 'removed') {
    return t('desktop.search.badge.removed');
  }
  const anchorKind = nodesById[result.id]?.anchorLink?.kind;
  if (anchorKind === 'highlight') {
    return t('desktop.search.badge.highlight');
  }
  if (anchorKind === 'cloze') {
    return t('desktop.search.badge.cloze');
  }
  return null;
}

function resolveWatchedFolderFallback(details: RuntimeNodeSourceDetails) {
  const pathValue = details.keepImportItem?.primaryPath?.trim();
  if (!pathValue) {
    return null;
  }
  const normalizedPath = pathValue.replace(/\\/g, '/');
  const segments = normalizedPath.split('/').filter(Boolean);
  return segments[segments.length - 1] ?? pathValue;
}

function resolveSearchResultSourceLabel(
  details: RuntimeNodeSourceDetails | null | undefined
) {
  if (!details) {
    return null;
  }
  if (details.keepImportItem?.sourceType === 'readwise') {
    return 'Readwise';
  }
  if (details.keepImportItem?.sourceType === 'generic') {
    return details.keepImportItem.ruleLabel?.trim() || resolveWatchedFolderFallback(details);
  }
  return null;
}

export function renderSearchResultSourceLabel(
  details: RuntimeNodeSourceDetails | null | undefined
): ReactNode {
  const label = resolveSearchResultSourceLabel(details);
  if (!label) {
    return null;
  }
  return <span className={appFloatingMetaBadgeClassName('text-[calc(1em-1px)] text-[color:var(--role-floating-text-muted)]')}>{label}</span>;
}

export function renderSearchResultMetaBadge(label: string | null): ReactNode {
  if (!label) {
    return null;
  }
  return <span className={appFloatingMetaBadgeClassName('text-[calc(1em-1px)] text-[color:var(--role-floating-text-muted)]')}>{label}</span>;
}

export function resolveExternalFolderLabel(result: WorkspaceSearchResult) {
  if (result.kind !== 'external' || !result.externalMatch) {
    return null;
  }
  const normalizedPath = result.externalMatch.folderPath.replace(/\\/g, '/');
  const segments = normalizedPath.split('/').filter(Boolean);
  return segments[segments.length - 1] ?? result.externalMatch.folderPath;
}
