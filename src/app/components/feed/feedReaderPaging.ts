import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';

import { markFeedKeyScroll } from './useFeedReadingProgress';

const BOTTOM_TOLERANCE_PX = 4;
const MIN_PAGE_PX = 80;
// Less than a full screen, so a few lines stay in view across the turn.
const PAGE_RATIO = 0.85;

/**
 * Scrolls the open post by one screen. Returns false when there is no further to go,
 * which for downwards means the end of the post is already on screen.
 */
export function pageFeedReader(editor: EditorAdapter, direction: 'down' | 'up') {
  const { clientHeight, scrollHeight, scrollTop } = editor.getScrollMetrics();
  const maxScrollTop = Math.max(0, scrollHeight - clientHeight);
  const remaining = direction === 'down' ? maxScrollTop - scrollTop : scrollTop;
  if (remaining <= BOTTOM_TOLERANCE_PX) return false;
  const delta = Math.max(MIN_PAGE_PX, Math.floor(clientHeight * PAGE_RATIO));
  markFeedKeyScroll();
  editor.setScrollTop(Math.max(0, Math.min(maxScrollTop, scrollTop + (direction === 'down' ? delta : -delta))));
  return true;
}

/**
 * A page key in Feed. At the end of a post the next press down opens the next post; a held
 * key stops there, so one press never both reaches the end and leaves the post.
 */
export function turnFeedPage({ currentId, direction, reader, repeat, shownId, step }: {
  currentId: string | null;
  direction: 'down' | 'up';
  reader: EditorAdapter | null;
  repeat: boolean;
  shownId: string | null;
  step: (delta: 1) => void;
}) {
  if (!currentId) {
    if (direction === 'down') step(1);
    return true;
  }
  // Until the picked post is on screen, the reader still holds the previous one.
  if (!reader || shownId !== currentId) return true;
  if (!pageFeedReader(reader, direction) && direction === 'down' && !repeat) step(1);
  return true;
}
