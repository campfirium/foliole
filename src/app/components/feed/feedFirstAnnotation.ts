import { useCallback, useRef, type MutableRefObject } from 'react';

import { toLineFeed } from '../../../../lib/core/anchors/anchorLineEndings';
import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import type { Node, NodeAnchorLink } from '../../../features/nodes/model/nodeTypes';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import { UNPLACED_ANNOTATION } from '../../../store/annotationAutosave';
import { ensureWorkspaceNodeDocumentReady } from '../../../store/workspaceNodePreparation';
import { isNodeDocumentLoaded } from '../../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../../store/workspaceStore';

import { errorMessage } from './feedArticleActions';
import { locateFeedSelectionInTopic, waitFor } from './feedSelectionAnnotation';
import { notifyFeedDataChanged } from './feedViewStore';

interface TextRange { from: number; originalText?: string; to: number }

/** A stand-in for a post not saved yet, so the selection toolbar can run on its reader. */
export function createFeedDraftNode(item: FeedItemWithLibraryMatch): Node {
  return {
    createdAt: item.updatedAt, id: item.topicNodeId, kind: 'topic', parentNodeId: null, reveal: null, title: item.title,
    updatedAt: item.updatedAt
  } as Node;
}

/** Rewrites a text anchor taken on the reader so it points at the same text in the saved Topic. */
export function remapAnchorLinkToTopic(
  link: NodeAnchorLink | undefined,
  readerSource: string,
  topicContent: string,
  item: Pick<FeedItemWithLibraryMatch, 'content' | 'title'>,
  readerBodyStart: number
): NodeAnchorLink | undefined | null {
  const locator = link?.locator as TextRange | { ranges: TextRange[] } | undefined;
  if (!link || !locator) return link;
  const ranges = 'ranges' in locator ? locator.ranges : [locator];
  const mapped: Array<{ from: number; originalText: string; to: number }> = [];
  for (const range of ranges) {
    const found = locateFeedSelectionInTopic(readerSource, range, topicContent, item, { readerBodyStart });
    if (!found) return null;
    mapped.push({ from: found.from, originalText: topicContent.slice(found.from, found.to), to: found.to });
  }
  return { ...link, locator: 'ranges' in locator ? { ranges: mapped } : mapped[0]! };
}

interface SavedTopic { nodeId: string; status: 'created' | 'restored' | 'other'; topic: string }

/** Saves the post's text alone and waits until the renderer holds the Topic body. */
async function saveTextOnly(itemId: string): Promise<SavedTopic> {
  const repository = getFeedRepository();
  if (!repository) throw new Error('Feed is unavailable');
  const result = await repository.saveToLibrary(itemId, { textOnly: true });
  notifyFeedDataChanged();
  const { nodeId } = result;
  // A Topic saved just now reaches the workspace a moment later.
  // A Topic brought back from the trash is there at once, but only counts once it is out of the trash.
  if (!await waitFor(() => {
    const state = useWorkspaceStore.getState();
    return state.nodesById[nodeId] && !state.trashedNodeIds.includes(nodeId) ? true : null;
  })) throw new Error('feed_topic_unavailable');
  void ensureWorkspaceNodeDocumentReady(nodeId, { keepWarm: true });
  const topic = await waitFor(() => {
    const node = useWorkspaceStore.getState().nodesById[nodeId];
    return node && isNodeDocumentLoaded(node) ? node.content : null;
  });
  if (topic === null) throw new Error('feed_topic_unavailable');
  return { nodeId, status: result.status === 'created' || result.status === 'restored' ? result.status : 'other', topic };
}

/** Where the selection sits in the reader's viewport, 0 at the top and 1 at the bottom. */
function selectionViewportRatio() {
  const selection = window.getSelection();
  const scroller = document.querySelector('[data-testid="feed-article-reader"] .cm-scroller');
  if (!selection || selection.rangeCount === 0 || !scroller) return null;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  const frame = scroller.getBoundingClientRect();
  if (frame.height <= 0 || (rect.width === 0 && rect.height === 0)) return null;
  return Math.min(0.9, Math.max(0.1, (rect.top - frame.top) / frame.height));
}

interface FirstAnnotationArgs {
  editorRef: MutableRefObject<EditorAdapter | null>;
  item: FeedItemWithLibraryMatch;
  readerBodyStart: number;
  onOpenNode: (nodeId: string) => void;
}

function readFirstAnnotationSource({ editorRef, item, onOpenNode, readerBodyStart }: FirstAnnotationArgs) {
  return { item, onOpenNode, ratio: selectionViewportRatio(), readerBodyStart, readerSource: editorRef.current?.getContent() ?? '' };
}

type FirstAnnotationSource = ReturnType<typeof readFirstAnnotationSource>;

/**
 * The first highlight, cloze or note on a post that is not in the library (or whose Topic is in the trash, which the save brings back): the post's text is
 * saved as a Topic (no waiting for images), the reader turns into that Topic in place, and
 * the annotation is made on the same text there. `wrap` turns the store's create function for
 * a Topic into one that does all of this first; `item` is the post shown now.
 */
export function useFeedFirstAnnotation(args: FirstAnnotationArgs) {
  const { t } = useLocalization();
  const latest = useRef(args);
  latest.current = args;
  const placed = useRef(new Map<string, { link: NodeAnchorLink | undefined; nodeId: string }>());
  const sources = useRef(new Map<string, FirstAnnotationSource>());
  const saving = useRef<{ itemId: string; promise: Promise<SavedTopic> } | null>(null);

  return useCallback(<Rest extends unknown[], Result>(
    create: (parentNodeId: string, ...rest: Rest) => Result | Promise<Result>,
    anchorIndex: number
  ) => async (parentNodeId: string, ...rest: Rest): Promise<Result | typeof UNPLACED_ANNOTATION | null> => {
    const link = rest[anchorIndex - 1] as NodeAnchorLink | undefined;
    const createOn = (nodeId: string, placedLink: NodeAnchorLink | undefined) => {
      const next = [...rest];
      next[anchorIndex - 1] = placedLink;
      return create(nodeId, ...(next as Rest));
    };
    // A note tries again until it is stored; its place in the Topic is already known then.
    const known = link && placed.current.get(link.id);
    if (known) return createOn(known.nodeId, known.link);
    // Read before anything async: the reader still shows the post's own text here. A later try of
    // the same note keeps this source, because another post can be open by then.
    const earlier = link && sources.current.get(link.id);
    const source = earlier ?? readFirstAnnotationSource(latest.current);
    if (link) sources.current.set(link.id, source);
    const { item, onOpenNode, ratio, readerBodyStart, readerSource } = source;
    try {
      if (!saving.current || saving.current.itemId !== item.id) saving.current = { itemId: item.id, promise: saveTextOnly(item.id) };
      const saved = await saving.current.promise;
      const open = { label: t('desktop.feed.openInLibrary'), onSelect: () => onOpenNode(saved.nodeId) };
      const remapped = remapAnchorLinkToTopic(link, readerSource, saved.topic, item, readerBodyStart);
      if (saved.status === 'created') showAppRuntimeNotice(t('desktop.feed.savedNotice'), 'success', open);
      else if (saved.status === 'restored') showAppRuntimeNotice(t('desktop.feed.restoredNotice'), 'success', open);
      if (remapped === null) {
        showAppRuntimeNotice(t('desktop.feed.annotateNotLocated'), 'info', open);
        return UNPLACED_ANNOTATION;
      }
      if (link) placed.current.set(link.id, { link: remapped, nodeId: saved.nodeId });
      const created = await createOn(saved.nodeId, remapped);
      if (ratio !== null && remapped?.locator && latest.current.item.id === item.id) void keepSelectionInView(latest.current.editorRef, saved.topic, remapped, ratio);
      return created;
    } catch (error) {
      saving.current = null;
      if (!earlier) showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
      return null;
    }
  }, [t]);
}

/** After the reader turned into the Topic, scrolls so the annotated text stays where it was on screen. */
async function keepSelectionInView(
  editorRef: MutableRefObject<EditorAdapter | null>,
  topic: string,
  link: NodeAnchorLink,
  ratio: number
) {
  const locator = link.locator as TextRange | { ranges: TextRange[] };
  const first = 'ranges' in locator ? locator.ranges[0] : locator;
  if (!first) return;
  const editor = await waitFor(() => {
    const current = editorRef.current;
    return current && current.getContent() === toLineFeed(topic) ? current : null;
  });
  if (!editor) return;
  const selection = { from: first.from, to: first.to };
  const reveal = () => editor.revealSelectionAtViewportRatio?.(selection, ratio);
  reveal();
  // The Topic's hidden frontmatter and later measurements can still move lines after the first reveal.
  requestAnimationFrame(() => requestAnimationFrame(reveal));
}
