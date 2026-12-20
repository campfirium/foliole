import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createEmptyEditorOperationHistory, getEditorOperationTopEntry, pushEditorOperationEntry, type EditorTextHistoryInput } from '../model/editorOperationHistory';

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

function createAdapter() {
  const host = document.createElement('div');
  document.body.append(host);
  const onChange = vi.fn();
  const onDocumentInput = vi.fn();
  const adapter = new CodeMirrorEditorAdapter(host, {
    initialContent: 'old content',
    onChange,
    onDocumentInput
  });
  const view = (adapter as unknown as { view: EditorView }).view;
  return { adapter, onChange, onDocumentInput, view };
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('CodeMirrorEditorAdapter external change flush boundaries', () => {
  it('flushes pending old-node content before switching node id', () => {
    vi.useFakeTimers();
    const { adapter, onChange, view } = createAdapter();
    adapter.setNodeId('node-A');

    view.dispatch({ changes: { from: 11, insert: ' draft' } });
    expect(onChange).not.toHaveBeenCalled();

    adapter.setNodeId('node-B');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('old content draft', { nodeId: 'node-A' });
    vi.advanceTimersByTime(300);
    expect(onChange).toHaveBeenCalledTimes(1);
    adapter.destroy();
  });

  it('keeps pending old-node content when the caller switches node id before applying next content', () => {
    vi.useFakeTimers();
    const { adapter, onChange, view } = createAdapter();
    adapter.setNodeId('node-A');

    view.dispatch({ changes: { from: 11, insert: ' draft' } });
    adapter.setNodeId('node-B');
    adapter.setContent('Beta body');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('old content draft', { nodeId: 'node-A' });
    expect(adapter.getContent()).toBe('Beta body');
    adapter.destroy();
  });

  it('reports raw document input before the buffered content flush', () => {
    vi.useFakeTimers();
    const { adapter, onChange, onDocumentInput, view } = createAdapter();
    adapter.setNodeId('node-A');

    view.dispatch({ changes: { from: 11, insert: ' draft' } });

    expect(onDocumentInput).toHaveBeenCalledWith({
      contentLength: 'old content draft'.length,
      isComposing: false,
      nodeId: 'node-A',
      origin: 'user'
    });
    expect(onChange).not.toHaveBeenCalled();

    vi.runAllTimers();

    expect(onChange).toHaveBeenCalledWith('old content draft', { nodeId: 'node-A' });
    adapter.destroy();
  });

  it('keeps newer typing when the flushed content comes back late as the editor value', () => {
    vi.useFakeTimers();
    const { adapter, onChange, view } = createAdapter();
    adapter.setNodeId('node-A');
    view.dispatch({ changes: { from: 11, insert: ' a' }, selection: { anchor: 13 }, userEvent: 'input.type' });
    vi.runAllTimers();
    view.dispatch({ changes: { from: 13, insert: 'b' }, selection: { anchor: 14 }, userEvent: 'input.type' });

    adapter.setContent('old content a');

    expect(adapter.getContent()).toBe('old content ab');
    expect(view.state.selection.main.head).toBe(14);
    vi.runAllTimers();
    expect(onChange).toHaveBeenLastCalledWith('old content ab', { nodeId: 'node-A' });
    adapter.destroy();
  });

});

describe('CodeMirrorEditorAdapter late external content', () => {
  it('still applies different external content while typing is waiting to be flushed', () => {
    vi.useFakeTimers();
    const { adapter, view } = createAdapter();
    adapter.setNodeId('node-A');
    view.dispatch({ changes: { from: 11, insert: ' a' }, userEvent: 'input.type' });
    vi.runAllTimers();
    view.dispatch({ changes: { from: 13, insert: 'b' }, userEvent: 'input.type' });

    adapter.setContent('synced content');
    expect(adapter.getContent()).toBe('synced content');
    // A later return to the earlier flushed text is a real change, not the echo of that flush.
    view.dispatch({ changes: { from: 0, insert: 'x' }, userEvent: 'input.type' });
    adapter.setContent('old content a');
    expect(adapter.getContent()).toBe('old content a');
    adapter.destroy();
  });

});

it('discards the delayed user buffer and publishes history replay immediately', () => {
  vi.useFakeTimers();
  const { adapter, onChange, onDocumentInput, view } = createAdapter();
  adapter.setNodeId('node-A');
  view.dispatch({ changes: { from: 11, insert: ' draft' }, userEvent: 'input.type' });
  const meta = onDocumentInput.mock.calls[0]?.[0] as {
    textTransactions?: EditorTextHistoryInput[];
  };
  const input = meta.textTransactions?.[0];
  const entry = getEditorOperationTopEntry(pushEditorOperationEntry(createEmptyEditorOperationHistory(), input!), 'node-A', 'undo');
  if (entry?.type !== 'text.edit') throw new Error('Missing native text entry');
  const buffer = (adapter as unknown as { externalChangeBuffer: { discardPending: () => void } }).externalChangeBuffer;
  const discardPending = vi.spyOn(buffer, 'discardPending');
  expect(entry).toBeTruthy();

  expect(adapter.applyTextHistory(entry, 'undo')).toBeTruthy();
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith('old content', { nodeId: 'node-A', origin: 'history' });
  expect(discardPending).toHaveBeenCalledOnce();
  adapter.destroy();
});

it('preserves the delayed user buffer when history evidence no longer matches', () => {
  vi.useFakeTimers();
  const { adapter, onChange, onDocumentInput, view } = createAdapter();
  adapter.setNodeId('node-A');
  view.dispatch({ changes: { from: 11, insert: ' draft' }, userEvent: 'input.type' });
  const meta = onDocumentInput.mock.calls[0]?.[0] as {
    textTransactions?: EditorTextHistoryInput[];
  };
  const input = meta.textTransactions?.[0];
  const entry = getEditorOperationTopEntry(pushEditorOperationEntry(createEmptyEditorOperationHistory(), input!), 'node-A', 'undo');
  if (entry?.type !== 'text.edit') throw new Error('Missing native text entry');
  const buffer = (adapter as unknown as { externalChangeBuffer: { discardPending: () => void } }).externalChangeBuffer;
  const discardPending = vi.spyOn(buffer, 'discardPending');
  expect(entry).toBeTruthy();

  view.dispatch({ changes: { from: view.state.doc.length, insert: ' newer' } });
  expect(adapter.applyTextHistory(entry!, 'undo')).toBe(false);
  expect(discardPending).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();

  vi.runAllTimers();
  expect(onChange).toHaveBeenCalledWith('old content draft newer', { nodeId: 'node-A' });
  adapter.destroy();
});

it('captures an explicitly marked range replacement for undo and redo', () => {
  const { adapter, onDocumentInput } = createAdapter();
  adapter.setNodeId('node-A');

  adapter.replaceRange(0, 'old content'.length, 'clean content', {
    userEvent: 'input.format-cleanup'
  });

  const meta = onDocumentInput.mock.calls[0]?.[0] as {
    textTransactions?: EditorTextHistoryInput[];
  };
  const input = meta.textTransactions?.[0];
  const entry = getEditorOperationTopEntry(pushEditorOperationEntry(createEmptyEditorOperationHistory(), input!), 'node-A', 'undo');
  if (entry?.type !== 'text.edit') throw new Error('Missing native text entry');
  expect(input!.beforeDoc.toString()).toBe('old content');
  expect(entry.nativeState!.doc.toString()).toBe('clean content');
  expect(entry.userEvent).toBe('input.format-cleanup');
  const undone = adapter.applyTextHistory(entry, 'undo');
  expect(undone).toBeTruthy();
  if (!undone) throw new Error('Native undo failed');
  expect(adapter.getContent()).toBe('old content');
  expect(adapter.applyTextHistory({ ...entry, nativeState: undone.nativeState }, 'redo')).toBeTruthy();
  expect(adapter.getContent()).toBe('clean content');
  adapter.destroy();
});
