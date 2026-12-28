import { cursorDocStart, selectDocStart } from '@codemirror/commands';
import { EditorView, type Command, type KeyBinding } from '@codemirror/view';

/**
 * CodeMirror only brings the text of the first line into view, which stops below the padding above it,
 * and does not scroll at all while that line starts with hidden Markdown such as a heading marker.
 */
function showingVeryTop(command: Command): Command {
  return (view) => {
    const handled = command(view);
    // Replaces the command's own scroll target, and still lets surrounding scrollers follow the caret.
    view.dispatch({ effects: EditorView.scrollIntoView(0) });
    view.scrollDOM.scrollTop = 0;
    return handled;
  };
}

const cursorVeryTop = showingVeryTop(cursorDocStart);
const selectVeryTop = showingVeryTop(selectDocStart);

/** Makes the shortcuts that go to the start of the document scroll all the way up. */
export function withDocumentStartAtVeryTop(bindings: readonly KeyBinding[]): KeyBinding[] {
  return bindings.map((binding) => binding.run === cursorDocStart
    ? { ...binding, run: cursorVeryTop, shift: selectVeryTop }
    : binding);
}
