import { defaultKeymap } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';
import { afterEach, expect, it } from 'vitest';

import type { EditorShortcutMap } from '../../../shared/commands/editorFormattingShortcuts';
import { APP_COMMAND_IDS } from '../../../shared/commands/ids';

import { createMarkdownFormattingKeyBinding } from './codeMirrorMarkdownFormatting';

let view: EditorView | null = null;
let shortcutMap: EditorShortcutMap = {};

function press(init: KeyboardEventInit) {
  view?.destroy();
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: 'word',
      extensions: keymap.of([createMarkdownFormattingKeyBinding(() => shortcutMap), ...defaultKeymap]),
      selection: { anchor: 0, head: 4 }
    })
  });
  runScopeHandlers(view, new KeyboardEvent('keydown', init), 'editor');
  return view.state.doc.toString();
}

afterEach(() => {
  view?.destroy();
  view = null;
  shortcutMap = {};
});

it('follows a changed shortcut and frees the old one', () => {
  shortcutMap = { [APP_COMMAND_IDS.toggleBold]: { primary: { key: 'g', ctrlKey: true } } };
  expect(press({ code: 'KeyG', ctrlKey: true, key: 'g' })).toBe('**word**');
  expect(press({ code: 'KeyB', ctrlKey: true, key: 'b' })).toBe('word');
});

it('stays off when the shortcut is cleared', () => {
  shortcutMap = { [APP_COMMAND_IDS.toggleItalic]: undefined };
  expect(press({ code: 'KeyI', ctrlKey: true, key: 'i' })).toBe('word');
});

it('matches the physical key on non-Latin layouts', () => {
  shortcutMap = { [APP_COMMAND_IDS.toggleBold]: { primary: { key: 'b', metaKey: true } } };
  expect(press({ code: 'KeyB', key: 'и', metaKey: true })).toBe('**word**');
});
