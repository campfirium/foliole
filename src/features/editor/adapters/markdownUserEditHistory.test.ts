import { EditorView } from '@codemirror/view';
import { afterEach, expect, it } from 'vitest';

import { APP_COMMAND_IDS } from '../../../shared/commands/ids';
import type { EditorTextHistoryInput } from '../model/editorOperationHistory';
import { nativeTextHistoryGroups } from '../model/nativeTextHistoryGroups';

import { markdownFormattingCommands } from './codeMirrorMarkdownFormatting';
import { markdownInputAssist } from './markdownInputAssist';
import { nativeHistoryTestView } from './nativeTextHistory.testSupport';

const views: EditorView[] = [];

const runtimes = new Map<EditorView, ReturnType<typeof nativeHistoryTestView>>();
function editor(content: string) {
  const runtime = nativeHistoryTestView(content, markdownInputAssist, 'topic');
  views.push(runtime.view);
  runtimes.set(runtime.view, runtime);
  return runtime;
}

function replay(view: EditorView, entry: EditorTextHistoryInput, mode: 'undo' | 'redo') {
  const runtime = runtimes.get(view)!;
  const top = runtime.top(mode);
  expect(top?.type === 'text.edit' ? top.nativeGroup : null)
    .toBe(entry.nativeState!.field(nativeTextHistoryGroups).undo.at(-1));
  expect(runtime.replay(mode)).toBe(true);
}

function input(view: EditorView, text: string) {
  const { from, to } = view.state.selection.main;
  const handled = view.state.facet(EditorView.inputHandler).some((handler) =>
    handler(view, from, to, text, () => view.state.update({ changes: { from, to, insert: text } })));
  expect(handled).toBe(true);
}

afterEach(() => views.splice(0).forEach((view) => view.destroy()));

it.each([[APP_COMMAND_IDS.toggleBold, '**'], [APP_COMMAND_IDS.toggleItalic, '*']] as const)('undoes %s then earlier typing and redoes both', (command, marker) => {
  const runtime = editor('important');
  runtime.view.dispatch({ changes: { from: 9, insert: ' typed' }, userEvent: 'input.type' });
  runtime.view.dispatch({ selection: { anchor: 9, head: 0 } });
  expect(markdownFormattingCommands[command](runtime.view)).toBe(true);
  expect(runtime.text()).toBe(`${marker}important${marker} typed`);
  expect(runtime.entries).toHaveLength(2);
  replay(runtime.view, runtime.entries[1]!, 'undo');
  expect(runtime.text()).toBe('important typed');
  expect(runtime.view.state.selection.main).toMatchObject({ anchor: 9, head: 0 });
  replay(runtime.view, runtime.entries[0]!, 'undo');
  expect(runtime.text()).toBe('important');
  replay(runtime.view, runtime.entries[0]!, 'redo');
  replay(runtime.view, runtime.entries[1]!, 'redo');
  expect(runtime.text()).toBe(`${marker}important${marker} typed`);
});

it('undoes fence completion and previous typing and redoes both', () => {
  const runtime = editor('');
  runtime.view.dispatch({ changes: { from: 0, insert: '``' }, selection: { anchor: 2 }, userEvent: 'input.type' });
  input(runtime.view, '`');
  expect(runtime.text()).toBe('```\n\n```');
  expect(runtime.entries).toHaveLength(2);
  replay(runtime.view, runtime.entries[1]!, 'undo');
  expect(runtime.text()).toBe('``');
  expect(runtime.view.state.selection.main.head).toBe(2);
  replay(runtime.view, runtime.entries[0]!, 'undo');
  expect(runtime.text()).toBe('');
  replay(runtime.view, runtime.entries[0]!, 'redo');
  replay(runtime.view, runtime.entries[1]!, 'redo');
  expect(runtime.text()).toBe('```\n\n```');
  expect(runtime.view.state.selection.main.head).toBe(4);
});

it('records the existing closing-fence insertion on Enter as reversible input', () => {
  const original = '```\ncode\n';
  const runtime = editor(original);
  input(runtime.view, '\n');
  const completed = runtime.text();
  expect(completed).toBe('```\ncode\n\n```\n');
  expect(runtime.entries).toHaveLength(1);
  replay(runtime.view, runtime.entries[0]!, 'undo');
  expect(runtime.text()).toBe(original);
  replay(runtime.view, runtime.entries[0]!, 'redo');
  expect(runtime.text()).toBe(completed);
});
