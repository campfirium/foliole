import { useEffect, useRef, useSyncExternalStore } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { useWorkspaceStore } from '../../../store/workspaceStore';

import { formatFeedReaderMarkdown } from './FeedArticleReader';
import { notifyFeedDataChanged } from './feedViewStore';

export type FeedSelectionAnnotationKind = 'cloze' | 'highlight' | 'note';

interface FeedReaderRegistration {
  adapter: () => EditorAdapter | null;
  item: () => FeedItemWithLibraryMatch | null;
  onOpenNode: (nodeId: string) => void;
  onFailed: (error: unknown) => void;
}

const readers: FeedReaderRegistration[] = [];
const readerListeners = new Set<() => void>();

function emitReadersChanged() {
  readerListeners.forEach((listener) => listener());
}

/** Whether a Feed reader or the Feed annotation surface is mounted, so selection commands stay available over it. */
export function useFeedReaderMounted() {
  return useSyncExternalStore((listener) => {
    readerListeners.add(listener);
    return () => readerListeners.delete(listener);
  }, () => readers.length > 0 || topicAnnotation !== null, () => false);
}
const WAIT_TIMEOUT_MS = 8000;

/** What the Feed annotation surface over a saved post can run on the reader's own selection. */
export interface FeedTopicAnnotationActions {
  editor: () => EditorAdapter | null;
  run: (kind: FeedSelectionAnnotationKind) => void;
}

let topicAnnotation: { current: FeedTopicAnnotationActions } | null = null;

/** Registers the surface of a saved post, so palette and keyboard annotation commands stay in Feed. */
export function useFeedTopicAnnotationActions(actions: FeedTopicAnnotationActions) {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const registration = { current: { editor: () => latest.current.editor(), run: (kind: FeedSelectionAnnotationKind) => latest.current.run(kind) } };
    topicAnnotation = registration;
    emitReadersChanged();
    return () => {
      if (topicAnnotation === registration) topicAnnotation = null;
      emitReadersChanged();
    };
  }, []);
}

/** The main workspace editor and the ordinary selection command to run on it. */
export interface FeedAnnotationTarget {
  annotate: () => void;
  editor: () => EditorAdapter | null;
}

/**
 * Highlight, cloze or note on a Feed post: the post is saved as a Topic, the Topic opens in
 * place with the same text selected, and `annotate` then runs the ordinary editor command.
 * Returns false when no Feed reader holds a selection, so the caller falls through.
 */
export function requestActiveFeedSelectionAnnotation(target: FeedAnnotationTarget, kind: FeedSelectionAnnotationKind) {
  // A post already in the library is annotated in place, on the Feed surface over its Topic.
  const surface = topicAnnotation?.current;
  const own = surface?.editor();
  if (surface && own && own.getSelection().from !== own.getSelection().to) {
    surface.run(kind);
    return true;
  }
  for (const reader of [...readers].reverse()) {
    const adapter = reader.adapter();
    const item = reader.item();
    if (!adapter || !item) continue;
    const selection = adapter.getSelection();
    if (selection.from === selection.to) continue;
    void annotateFeedSelection(reader, item, adapter.getContent(), selection, target).catch(reader.onFailed);
    return true;
  }
  return false;
}

export function useFeedSelectionAnnotation(args: {
  adapterRef: { current: EditorAdapter | null };
  item: FeedItemWithLibraryMatch | null;
  onFailed: (error: unknown) => void;
  onOpenNode: (nodeId: string) => void;
}) {
  const latest = useRef(args);
  latest.current = args;
  useEffect(() => {
    const registration: FeedReaderRegistration = {
      adapter: () => latest.current.adapterRef.current,
      item: () => latest.current.item,
      onFailed: (error) => latest.current.onFailed(error),
      onOpenNode: (nodeId) => latest.current.onOpenNode(nodeId)
    };
    readers.push(registration);
    emitReadersChanged();
    return () => {
      readers.splice(readers.indexOf(registration), 1);
      emitReadersChanged();
    };
  }, []);
}

async function annotateFeedSelection(
  reader: FeedReaderRegistration,
  item: FeedItemWithLibraryMatch,
  readerSource: string,
  selection: { from: number; to: number },
  target: FeedAnnotationTarget
) {
  const nodeId = await resolveTopicForAnnotation(item);
  // A Topic saved just now reaches the workspace a moment later; opening it earlier is a no-op.
  await waitFor(() => useWorkspaceStore.getState().nodesById[nodeId] ? true : null);
  reader.onOpenNode(nodeId);
  // The Topic editor is ready once the Topic is active and its text holds the selected passage.
  const located = await waitFor(() => {
    const editor = target.editor();
    if (!editor || useWorkspaceStore.getState().activeNodeId !== nodeId) return null;
    const range = locateFeedSelectionInTopic(readerSource, selection, editor.getContent(), item);
    return range ? { editor, range } : null;
  });
  if (!located) return;
  located.editor.setSelection(located.range);
  target.annotate();
}

async function resolveTopicForAnnotation(item: FeedItemWithLibraryMatch) {
  if (item.libraryState === 'saved') return item.topicNodeId;
  if (item.readwiseNodeId && item.libraryState === 'none') return item.readwiseNodeId;
  const repository = getFeedRepository();
  if (!repository) throw new Error('Feed is unavailable');
  const result = await repository.saveToLibrary(item.id);
  notifyFeedDataChanged();
  return result.nodeId;
}

/** Reader text without heading markers, plus where each kept character sits in the original. */
function withoutHeadingMarkers(source: string) {
  let text = '';
  const map: number[] = [];
  let lineStart = 0;
  while (lineStart <= source.length) {
    const newline = source.indexOf('\n', lineStart);
    const lineEnd = newline < 0 ? source.length : newline;
    const marker = /^ {0,3}#{1,6}[ \t]+/.exec(source.slice(lineStart, lineEnd));
    for (let index = lineStart + (marker?.[0].length ?? 0); index <= lineEnd && index < source.length; index += 1) {
      text += source[index];
      map.push(index);
    }
    if (newline < 0) break;
    lineStart = newline + 1;
  }
  map.push(source.length);
  return { map, text };
}

/** Where a Topic's own text starts: after the frontmatter block and the `# title` line. */
function topicBodyStart(topic: string) {
  let start = 0;
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(topic);
  if (frontmatter) start = frontmatter[0].length;
  const title = /^\s*# [^\n]*(?:\n|$)/.exec(topic.slice(start));
  return title ? start + title[0].length : start;
}

export interface FeedReaderSelectionContext {
  /** Where the post text starts in the reader (after its `# title` and meta lines). */
  readerBodyStart?: number;
}

/**
 * Maps a selection in the reader onto the saved Topic. Only the post text is compared: the
 * reader's title and meta lines and the Topic's frontmatter and title are skipped, heading
 * markers are ignored because saving demotes headings, and the occurrence index of the text
 * picks between repeats. The range returned is always in the Topic's own text.
 */
export function locateFeedSelectionInTopic(
  readerSource: string,
  selection: { from: number; to: number },
  topicContent: string,
  item: Pick<FeedItemWithLibraryMatch, 'content' | 'title'>,
  context: FeedReaderSelectionContext = {}
) {
  const raw = readerSource.slice(selection.from, selection.to);
  const text = raw.trim();
  if (!text) return null;
  // A post in the library is already read from its Topic: the selection is a Topic range.
  if (readerSource === topicContent) return selection;
  const from = selection.from + (raw.length - raw.trimStart().length);
  const bodyStart = context.readerBodyStart ?? formatFeedReaderMarkdown({ content: '', title: item.title }).length;
  if (from < bodyStart) return null;
  const reader = withoutHeadingMarkers(readerSource.slice(bodyStart));
  const needle = withoutHeadingMarkers(text).text;
  const readerFrom = reader.map.findIndex((position) => position >= from - bodyStart);
  const occurrence = countOccurrences(reader.text.slice(0, Math.max(0, readerFrom)), needle);
  const offset = topicBodyStart(topicContent);
  const topic = withoutHeadingMarkers(topicContent.slice(offset));
  const starts: number[] = [];
  for (let index = topic.text.indexOf(needle); index >= 0; index = topic.text.indexOf(needle, index + 1)) starts.push(index);
  const start = starts[occurrence];
  if (start === undefined || !needle) return null;
  return { from: offset + topic.map[start]!, to: offset + topic.map[start + needle.length - 1]! + 1 };
}

function countOccurrences(value: string, text: string) {
  let count = 0;
  for (let index = value.indexOf(text); index >= 0; index = value.indexOf(text, index + 1)) count += 1;
  return count;
}

export async function waitFor<T>(read: () => T | null) {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  for (;;) {
    const value = read();
    if (value !== null) return value;
    if (Date.now() > deadline) return null;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
  }
}
