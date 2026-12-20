import { defaultKeymap, undo } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, runScopeHandlers } from '@codemirror/view';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usesMacShortcutProjection } from '../../../shared/platform/runtime/operatingSystem';
import { setEditorDisplayMode } from '../model/editorDisplayMode';
import { folioleMarkdownLanguageExtensions } from '../model/folioleMarkdownParser';
import { nativeTextHistoryExtensions, nativeTextHistoryInputFilter } from '../model/nativeTextHistoryGroups';


import { createMarkdownFormattingKeyBinding } from './codeMirrorMarkdownFormatting';
import { structuredListKeymap } from './codeMirrorStructuredListKeymap';
import { markdownLinePlugin } from './liveMarkdownLinePlugin';
import { strongCaretKeymap } from './strongCaretCommands';
import { resolveStrongCaretTail } from './strongCaretTail';
import { strongCaretInputHandler, strongCaretTransactionFilter } from './strongCaretTransactions';

let view: EditorView | null = null;

/** `|` marks the caret, or both ends of a selection. */
function open(marked: string) {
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
        strongCaretKeymap,
        strongCaretTransactionFilter,
        strongCaretInputHandler
      ],
      selection: EditorSelection.single(anchor, head)
    })
  });
}

function shown() {
  const { doc, selection: { main } } = view!.state;
  const text = doc.toString();
  if (main.empty) return `${text.slice(0, main.head)}|${text.slice(main.head)}`;
  return `${text.slice(0, main.from)}|${text.slice(main.from, main.to)}|${text.slice(main.to)}`;
}

const KEY_CODES: Record<string, number> = { ArrowLeft: 37, ArrowRight: 39, Backspace: 8, Delete: 46, Enter: 13, b: 66 };

function press(key: string, modifiers: KeyboardEventInit = {}) {
  runScopeHandlers(view!, new KeyboardEvent('keydown', { key, keyCode: KEY_CODES[key] ?? 0, ...modifiers }), 'editor');
  return shown();
}

function type(text: string) {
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

describe('caret sides of hidden bold markers', () => {
  it('switches sides at the end of a line before moving on', () => {
    open('**加粗|**\n下一行');
    expect(resolveStrongCaretTail(view!.state)).toBe('left');
    expect(press('ArrowRight')).toBe('**加粗**|\n下一行');
    expect(resolveStrongCaretTail(view!.state)).toBe('right');
    expect(press('ArrowRight')).toBe('**加粗**\n|下一行');
    press('ArrowLeft');
    expect(press('ArrowLeft')).toBe('**加粗|**\n下一行');
    expect(press('ArrowLeft')).toBe('**加|粗**\n下一行');
  });

  it('switches sides at the start of a line', () => {
    open('|**加粗**');
    expect(resolveStrongCaretTail(view!.state)).toBe('left');
    expect(press('ArrowRight')).toBe('**|加粗**');
    expect(resolveStrongCaretTail(view!.state)).toBe('right');
    expect(press('ArrowRight')).toBe('**加|粗**');
  });

  it('types in the style the tail points to', () => {
    open('**加粗|**');
    expect(type('字')).toBe('**加粗字|**');
    press('ArrowRight');
    expect(type('字')).toBe('**加粗字**字|');
  });

  it('keeps typed text on the caret side when the browser reports the other side', () => {
    open('**加粗**|');
    const handled = view!.state.facet(EditorView.inputHandler)
      .some((handler) => handler(view!, 4, 4, '字', () => view!.state.update({})));
    expect(handled).toBe(true);
    expect(shown()).toBe('**加粗**字|');
  });

  it('settles clicks outside the bold text', () => {
    open('|**加粗** 后');
    view!.dispatch({ selection: { anchor: 4 }, userEvent: 'select.pointer' });
    expect(shown()).toBe('**加粗**| 后');
    view!.dispatch({ selection: { anchor: 2 }, userEvent: 'select.pointer' });
    expect(shown()).toBe('|**加粗** 后');
  });

  it('never rests between the two characters of a marker', () => {
    open('|**加粗**');
    view!.dispatch({ selection: { anchor: 5 } });
    expect(shown()).toBe('**加粗**|');
  });

  it('extends a selection past an edge with one key press', () => {
    open('**加粗|**后面');
    expect(press('ArrowRight', { shiftKey: true })).toBe('**加粗|**后|面');
  });

  it('leaves source mode and code blocks alone', () => {
    open('```\n**加粗**|\n```');
    expect(resolveStrongCaretTail(view!.state)).toBeNull();
    expect(press('Backspace')).toBe('```\n**加粗*|\n```');
    view!.destroy();
    setEditorDisplayMode('source');
    open('**加粗**|');
    expect(press('Backspace')).toBe('**加粗*|');
  });
});

describe('Enter around bold text', () => {
  it.each([
    ['inside the end', '**加粗|**', '**加粗**\n|'],
    ['outside the end', '**加粗**|', '**加粗**\n|'],
    ['inside the end before plain text', '**加粗|**后', '**加粗**\n|后'],
    ['inside the start', '**|加粗**', '\n|**加粗**'],
    ['outside the start', '前|**加粗**', '前\n|**加粗**'],
    ['in the middle', '**加|粗**', '**加**\n**|粗**'],
    ['beside a space', '**one| two**', '**one**\n**|two**'],
    ['after a space', '**one |two**', '**one** \n**|two**'],
    ['at the end of a list item', '- **加粗|**', '- **加粗**\n- |'],
    ['in the middle of a list item', '- **加|粗**', '- **加**\n- **|粗**'],
    ['in a numbered list', '1. **加|粗**\n2. 后', '1. **加**\n2. **|粗**\n3. 后'],
    ['over part of the bold text', '**加|粗|**', '**加**\n|']
  ])('keeps markers paired %s', (_name, before, after) => {
    open(before);
    expect(press('Enter')).toBe(after);
  });
});

describe('deleting around bold text', () => {
  it.each([
    ['the last bold character from outside', 'Backspace', '**加粗**|', '**加|**'],
    ['the last bold character from inside', 'Backspace', '**加粗|**', '**加|**'],
    ['the only bold character', 'Backspace', '前**粗**|后', '前|后'],
    ['plain text before the bold text', 'Backspace', '前面**|加粗**', '前|**加粗**'],
    ['the first bold character', 'Delete', '|**加粗**', '**|粗**'],
    ['plain text after the bold text', 'Delete', '**加粗|**后面', '**加粗**|面'],
    ['plain text between two bold spans', 'Backspace', '**a**x|**b**', '**a|b**'],
    ['the line break between two bold lines', 'Delete', '**a**|\n**b**', '**a|b**'],
    ['across the closing marker', 'Backspace', '**加|粗**后|面', '**加|**面'],
    ['across the opening marker', 'Backspace', '前|面**加|粗**', '前|**粗**'],
    ['from one bold span into another', 'Backspace', '**a|b** c **d|e**', '**a|e**'],
    ['all bold text', 'Backspace', '前**|加粗|**后', '前|后'],
    ['across lines', 'Backspace', '**加|粗**\n**另|一行**', '**加|一行**']
  ])('keeps markers paired when deleting %s', (_name, key, before, after) => {
    open(before);
    expect(press(key)).toBe(after);
  });

  it('keeps retyped text bold after deleting the last bold character', () => {
    open('**加粗**|');
    press('Backspace');
    expect(type('重')).toBe('**加重|**');
  });

  it('replaces a selection in the style of its first character', () => {
    open('**加|粗**后|面');
    expect(type('X')).toBe('**加X|**面');
    view!.destroy();
    open('前|面**加|粗**');
    expect(type('X')).toBe('前X|**粗**');
    view!.destroy();
    open('|**加粗**|');
    expect(type('X')).toBe('**X|**');
  });
});

describe('undo around bold text', () => {
  it.each([
    ['a split line', '**加|粗**', () => press('Enter')],
    ['a deletion across the closing marker', '**加|粗**后|面', () => press('Backspace')]
  ])('restores %s in one step and keeps earlier typing', (_name, before, edit) => {
    open('**加粗**后面|');
    type('字');
    const marked = before.split('|');
    const typed = before.replaceAll('|', '');
    view!.dispatch({ changes: { from: 0, insert: typed, to: view!.state.doc.length }, userEvent: 'input.paste' });
    const anchor = marked[0]!.length;
    view!.dispatch({ selection: { anchor, head: marked.length === 3 ? anchor + marked[1]!.length : anchor } });
    edit();
    expect(view!.state.doc.toString()).not.toBe(typed);
    undo(view!);
    expect(view!.state.doc.toString()).toBe(typed);
    undo(view!);
    expect(view!.state.doc.toString()).toBe('**加粗**后面字');
  });
});

describe('the bold shortcut', () => {
  it.each([
    ['extends bold over a partly bold selection', '|前**加|粗**', '**|前加|粗**'],
    ['removes bold from a selected middle', '**a|b|c**', '**a**|b|**c**'],
    ['joins two bold spans', '**|a** x **b|**', '**|a x b|**'],
    ['leaves boundary spaces outside', '|one |two', '**|one** |two'],
    ['formats each line and skips list markers', '|- a\n- b|', '|- **a**\n- **b|**'],
    ['removes bold around the caret', '**加|粗**', '加|粗'],
    ['switches sides at an edge', '**加粗|**', '**加粗**|'],
    ['starts bold text at the caret', 'a |', 'a **|**']
  ])('%s', (_name, before, after) => {
    open(before);
    expect(press('b', usesMacShortcutProjection() ? { metaKey: true } : { ctrlKey: true })).toBe(after);
  });
});

it('stays off where touch is the main input, such as a phone browser', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    addEventListener: vi.fn(), addListener: vi.fn(), matches: query === '(pointer: coarse)', removeEventListener: vi.fn(), removeListener: vi.fn()
  }));
  open('**加粗|**');
  expect(resolveStrongCaretTail(view!.state)).toBeNull();
});
