import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { clearAppRuntimeNotice, useAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { PdfSelectionContextMenu, usePdfSelectionContextMenu } from './PdfSelectionContextMenu';

const FAILED = 'Could not save annotation. Try again.';
const originalState = useWorkspaceStore.getState();
let noticeId: number | null = null;

afterEach(() => {
  vi.useRealTimers();
  act(() => { if (noticeId) clearAppRuntimeNotice(noticeId); });
  noticeId = null;
  useWorkspaceStore.setState({
    createHighlightNodeFromSelection: originalState.createHighlightNodeFromSelection,
    createQANodeFromSelection: originalState.createQANodeFromSelection
  });
});

function Harness({ createHighlight = async () => false, nodeId = 'pdf-node' }: { createHighlight?: () => Promise<boolean>; nodeId?: string }) {
  const menu = usePdfSelectionContextMenu({ nodeId, onCreateHighlightFromSelection: createHighlight });
  const notice = useAppRuntimeNotice();
  noticeId = notice?.id ?? null;
  return (
    <>
      <div data-pdf-page-number="1" data-testid="pdf" onContextMenu={menu.handleContextMenu} ref={(element) => { menu.surfaceRef.current = element; }}>PDF text</div>
      <output>{notice?.message}</output>
      <button onClick={() => menu.openSelectionToolbar({ locator: { page: 1, x: 0.25, y: 0.5 }, selectionText: 'Selected' }, { left: 100, top: 80 })}>Select</button>
      <PdfSelectionContextMenu
        note={menu.note}
        onClose={menu.closeSelectionMenu}
        onCreateCloze={menu.handleCreateCloze}
        onCreateHighlight={menu.handleCreateHighlight}
        state={menu.selectionMenuState}
      />
    </>
  );
}

function openToolbar() {
  fireEvent.click(screen.getByRole('button', { name: 'Select' }));
  return screen.getAllByRole('toolbar')[0]!.querySelectorAll('button');
}

function writeNote(text: string) {
  fireEvent.click(openToolbar()[1]!);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
}

it.each([
  ['refused', async () => false],
  ['thrown', async () => { throw new Error('disk'); }]
])('says a highlight was not saved when it is %s', async (_, createHighlight) => {
  renderWithLocalization(<Harness createHighlight={createHighlight} />);
  const button = openToolbar()[0]!;
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByRole('status')).toHaveTextContent(FAILED);
  expect(screen.getByRole('toolbar')).toBeInTheDocument();
});

it('says a cloze was not saved', async () => {
  useWorkspaceStore.setState({ createQANodeFromSelection: vi.fn(async () => null) });
  renderWithLocalization(<Harness />);
  const button = openToolbar()[2]!;
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByRole('status')).toHaveTextContent(FAILED);
});

it('tries a note again on its own until it is saved, also after another PDF is shown', async () => {
  vi.useFakeTimers();
  const createHighlight = vi.fn<(...args: unknown[]) => Promise<string | null>>(async () => null);
  useWorkspaceStore.setState({ createHighlightNodeFromSelection: createHighlight as never });
  const view = renderWithLocalization(<Harness />);
  writeNote('Reader thought');
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(createHighlight).toHaveBeenCalledOnce();
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();

  view.rerender(<Harness nodeId="other-pdf" />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  createHighlight.mockResolvedValue('note-1');
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  const saved = createHighlight.mock.calls.at(-1)!;
  expect(saved[0]).toBe('pdf-node');
  expect(saved[1]).toContain('Reader thought');
  const calls = createHighlight.mock.calls.length;
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(createHighlight).toHaveBeenCalledTimes(calls);
});

it('closes a written note on a click elsewhere', async () => {
  const createHighlight = vi.fn(async () => 'note-1');
  useWorkspaceStore.setState({ createHighlightNodeFromSelection: createHighlight });
  renderWithLocalization(<Harness />);
  writeNote('Reader thought');
  await act(async () => { fireEvent.mouseDown(screen.getByTestId('pdf'), { button: 0 }); });
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(createHighlight).toHaveBeenCalledOnce();
});

it('treats a highlight as done once its note was written', async () => {
  const highlightOnly = vi.fn(async () => true);
  useWorkspaceStore.setState({ createHighlightNodeFromSelection: vi.fn(async () => 'note-1') });
  renderWithLocalization(<Harness createHighlight={highlightOnly} />);
  writeNote('Reader thought');
  await act(async () => { fireEvent.click(screen.getByRole('toolbar').querySelectorAll('button')[0]!); });
  expect(highlightOnly).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});
