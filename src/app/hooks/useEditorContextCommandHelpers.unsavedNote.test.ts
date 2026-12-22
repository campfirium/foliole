import { afterEach, expect, it, vi } from 'vitest';

import { createHandleEditorContextMenu, createSelectionCommandRunner } from './useEditorContextCommandHelpers';

const payloadAt = (from: number) => ({ entries: [{ locator: { from, originalText: 'word', to: from + 4 } }] }) as never;
let live = payloadAt(20);

vi.mock('../contextCommands', async (original) => ({
  ...await original<object>(),
  getSelectionCommandPayload: () => live
}));

function writeNote() {
  document.body.innerHTML = '<div data-unsaved-annotation-note="true"></div>';
}

afterEach(() => { document.body.innerHTML = ''; });

it.each([0, 20])('leaves a note being written alone when a command runs with the selection at %i', (from) => {
  const close = vi.fn();
  const onApplied = vi.fn();
  const run = createSelectionCommandRunner({ activeNodeId: 'node-1', contextMenu: { payload: payloadAt(0) } }, { current: {} as never }, close);
  writeNote();
  live = payloadAt(from);
  run(onApplied, 'highlight');
  expect(onApplied).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();

  document.body.innerHTML = '';
  run(onApplied, 'highlight');
  expect(onApplied).toHaveBeenCalledOnce();
});

it('does not replace a note being written with the right-click menu', () => {
  const setContextMenu = vi.fn();
  writeNote();
  createHandleEditorContextMenu({
    activeNode: { id: 'node-1' } as never,
    activeNodeId: 'node-1',
    editorRef: { current: null },
    isTrashViewOpen: false,
    nodesById: {},
    setContextMenu
  })({ clientX: 0, clientY: 0, preventDefault: vi.fn() } as never);
  expect(setContextMenu).not.toHaveBeenCalled();
});
