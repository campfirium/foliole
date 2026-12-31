import type { TextPoint } from '../../../features/editor/adapters/sectionTextEditor';

const WORDS_LENGTH = 12;

/** Where a card was clicked, with the words that follow there: lists are indented less on a card than while editing. */
export function readStructureClickPoint({ clientX: x, clientY: y }: { clientX: number; clientY: number }): TextPoint {
  const at = document.caretPositionFromPoint?.(x, y);
  const text = at?.offsetNode instanceof Text ? at.offsetNode.data.slice(at.offset, at.offset + WORDS_LENGTH) : '';
  return { words: text.split('\n')[0]!, x, y };
}
