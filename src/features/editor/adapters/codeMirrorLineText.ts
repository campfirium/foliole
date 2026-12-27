import { Decoration, EditorView } from '@codemirror/view';

const lineText = Decoration.mark({ class: 'cm-line-text' });

/**
 * Marks the whole text, so CodeMirror always measures its own sample line for the standard line height. It would
 * otherwise measure any short line of bare text on screen, paragraph spacing included, and drop the real heights
 * of the whole document whenever that line scrolls in or out.
 */
export const lineTextMarks = EditorView.outerDecorations.compute(['doc'], ({ doc }) =>
  doc.length ? Decoration.set(lineText.range(0, doc.length)) : Decoration.none);
