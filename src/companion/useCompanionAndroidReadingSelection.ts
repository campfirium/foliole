import { useCallback, useEffect, useRef, type RefObject } from 'react';

import type { EditorAdapter } from '../features/editor/adapters/EditorAdapter';
import { subscribeAndroidReadingTouchRelease } from '../shared/platform/companion/reading/androidReadingTouchRelease';

import { resolveCompanionSelectionCommandPayload } from './companionSelectionCommandPayload';
import { isCompanionArticleInteractiveTarget } from './companionSelectionToolbarDom';

import type { SelectionCommandPayload } from '@/shared/selectionCommandPayload';

interface Args {
  enabled: boolean;
  nodeId: string;
  editorRef: RefObject<EditorAdapter | null>;
  /** Selectable text that is not the article's editor, e.g. the full-screen table preview. */
  surface?: Element | undefined;
  accept: (payload: SelectionCommandPayload, nativeText: string) => void;
}

type ReadingTouch = {
  editor: EditorAdapter;
  from?: number | undefined;
  to?: number | undefined;
};

function readingContent(target: EventTarget | null, surface: Element | undefined) {
  if (!(target instanceof Element) || isCompanionArticleInteractiveTarget(target)) return null;
  if (surface) return surface.contains(target) ? surface : null;
  return target.closest('.cm-content');
}

function isOwnReadingContent(content: Element | null, nodeId: string, surface: Element | undefined): content is Element {
  if (!content) return false;
  return content === surface ||
    content.closest('[data-companion-article-document]')?.getAttribute('data-node-id') === nodeId;
}

export function useCompanionAndroidReadingSelection(args: Args) {
  const latest = useRef(args);
  latest.current = args;
  const { enabled, nodeId, editorRef, surface } = args;
  const held = useRef(false);
  const isTouchHeld = useCallback(() => held.current, []);
  useEffect(() => {
    if (!enabled) return;
    let start: ReadingTouch | null = null;
    // Take over only on the native release: a long press keeps extending the system selection while
    // the finger is down, even after WebView has canceled the page's touch.
    const release = subscribeAndroidReadingTouchRelease(() => {
      const gesture = start;
      start = null;
      held.current = false;
      if (!gesture || gesture.editor !== editorRef.current) return;
      const payload = resolveCompanionSelectionCommandPayload(nodeId, gesture.editor);
      const range = payload?.entries.length === 1 ? payload.entries[0]?.range : undefined;
      if (!payload || !range || (gesture.from === range.from && gesture.to === range.to)) return;
      latest.current.accept(payload, window.getSelection()?.toString() ?? '');
      window.getSelection()?.removeAllRanges();
    });
    if (!release) return;
    const touchStart = (event: TouchEvent) => {
      start = null;
      held.current = false;
      const editor = editorRef.current;
      const content = readingContent(event.target, surface);
      if (!editor || event.touches.length !== 1 || !isOwnReadingContent(content, nodeId, surface)) return;
      const previous = resolveCompanionSelectionCommandPayload(nodeId, editor)?.entries[0]?.range;
      start = { editor, from: previous?.from, to: previous?.to };
      held.current = true;
    };
    document.addEventListener('touchstart', touchStart, { capture: true, passive: true });
    return () => {
      held.current = false;
      release();
      document.removeEventListener('touchstart', touchStart, true);
    };
  }, [editorRef, enabled, nodeId, surface]);
  return isTouchHeld;
}
