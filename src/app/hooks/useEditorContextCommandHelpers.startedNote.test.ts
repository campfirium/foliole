import { afterEach, expect, it, vi } from 'vitest';

import { createSelectionCommandRunner } from './useEditorContextCommandHelpers';

const payloadAt = (from: number) => ({ entries: [{ locator: { from, originalText: 'word', to: from + 4 } }] }) as never;
const live = payloadAt(20);

vi.mock('../contextCommands', async (original) => ({
  ...await original<object>(),
  getSelectionCommandPayload: () => live
}));

function writeNote() {
  document.body.innerHTML = '<div data-started-annotation-note="true"></div>';
}

afterEach(() => { document.body.innerHTML = ''; });

it('closes a started note instead of highlighting its passage again, and still makes a cloze', () => {
  const close = vi.fn();
  const onApplied = vi.fn();
  const own = payloadAt(0);
  const run = createSelectionCommandRunner({ activeNodeId: 'node-1', contextMenu: { payload: own } }, { current: {} as never }, close);
  writeNote();
  run(onApplied, 'highlight');
  expect(onApplied).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();

  run(onApplied, 'cloze');
  expect(onApplied).toHaveBeenCalledExactlyOnceWith(own);
});
