import { defaultKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';
import { afterEach, beforeEach, vi } from 'vitest';

import { setEditorDisplayMode } from '../model/editorDisplayMode';
import { folioleMarkdownLanguageExtensions } from '../model/folioleMarkdownParser';
import { nativeTextHistoryExtensions, nativeTextHistoryInputFilter } from '../model/nativeTextHistoryGroups';

import { createMarkdownFormattingKeyBinding } from './codeMirrorMarkdownFormatting';
import { structuredListKeymap } from './codeMirrorStructuredListKeymap';
import { markdownLinePlugin } from './liveMarkdownLinePlugin';
import { markCaretKeymap } from './markCaretCommands';
import { pendingMarkEnd } from './markCaretPending';
import { markCaretTap } from './markCaretTap';
import { markCaretInputHandler, markCaretTransactionFilter } from './markCaretTransactions';

/** Opens one editor per test with the caret extensions and the keymaps they cooperate with. */
export let view: EditorView | null = null;

/** `|` marks the caret, or both ends of a selection. */
export function open(marked: string) {
  const [first = '', second, third] = marked.split('|');
  const anchor = first.length;
  const head = third === undefined ? anchor : anchor + second!.length;
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: marked.replaceAll('|', ''),
      extensions: [
        markdown({ base: markdownLanguage, extensions: folioleMarkdownLanguageExtensions }),
        Prec.highest(keymap.of(structuredListKeymap)),
        keymap.of([createMarkdownFormattingKeyBinding(), ...defaultKeymap]),
        nativeTextHistoryExtensions,
        nativeTextHistoryInputFilter(),
        markdownLinePlugin,
        markCaretKeymap,
        pendingMarkEnd,
        markCaretTransactionFilter,
        markCaretInputHandler,
        markCaretTap
      ],
      selection: EditorSelection.single(anchor, head)
    })
  });
}

export function shown() {
  const { doc, selection: { main } } = view!.state;
  const text = doc.toString();
  if (main.empty) return `${text.slice(0, main.head)}|${text.slice(main.head)}`;
  return `${text.slice(0, main.from)}|${text.slice(main.from, main.to)}|${text.slice(main.to)}`;
}

const KEY_CODES: Record<string, number> = { ArrowLeft: 37, ArrowRight: 39, Backspace: 8, Delete: 46, Enter: 13, b: 66, i: 73 };

export function press(key: string, modifiers: KeyboardEventInit = {}) {
  runScopeHandlers(view!, new KeyboardEvent('keydown', { key, keyCode: KEY_CODES[key] ?? 0, ...modifiers }), 'editor');
  return shown();
}

export function type(text: string) {
  view!.dispatch({ ...view!.state.replaceSelection(text), userEvent: 'input.type' });
  return shown();
}

beforeEach(() => setEditorDisplayMode('preview'));

afterEach(() => {
  view?.destroy();
  view = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});
