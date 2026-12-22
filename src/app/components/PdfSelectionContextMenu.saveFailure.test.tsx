import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { clearAppRuntimeNotice, useAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { forgetPdfNote } from './pdfNoteDrafts';
import { PdfSelectionContextMenu, usePdfSelectionContextMenu } from './PdfSelectionContextMenu';

const FAILED = 'Could not save annotation. Try again.';
const originalState = useWorkspaceStore.getState();
let noticeId: number | null = null;

afterEach(() => {
  forgetPdfNote('pdf-node');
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
        noteDraft={menu.noteDraft}
        noteFailed={menu.noteFailed}
        noteOpen={menu.noteOpen}
        noteSaving={menu.noteSaving}
        onCreateCloze={menu.handleCreateCloze}
        onCreateHighlight={menu.handleCreateHighlight}
        onCreateNote={menu.handleCreateNote}
        setNoteDraft={menu.setNoteDraft}
        setNoteOpen={menu.setNoteOpen}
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

it('keeps the note and explains the failure inside its panel until it is edited', async () => {
  useWorkspaceStore.setState({ createHighlightNodeFromSelection: vi.fn(async () => null) });
  renderWithLocalization(<Harness />);
  writeNote('Reader thought');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
  expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Reader thought!' } });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('closes on a click elsewhere only while nothing has been written', () => {
  renderWithLocalization(<Harness />);
  writeNote('Reader thought');
  const pdf = screen.getByTestId('pdf');
  fireEvent.mouseDown(pdf, { button: 0 });
  fireEvent.mouseUp(pdf, { button: 0 });
  fireEvent.contextMenu(pdf);
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } });
  fireEvent.mouseDown(pdf, { button: 0 });
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('reopens an unfinished note when its PDF is shown again, until it is cancelled', () => {
  const first = renderWithLocalization(<Harness />);
  writeNote('Reader thought');
  first.unmount();
  const other = renderWithLocalization(<Harness nodeId="other-pdf" />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  other.unmount();
  const again = renderWithLocalization(<Harness />);
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  again.unmount();
  renderWithLocalization(<Harness />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('keeps each note with its own PDF when the document changes in place', () => {
  const view = renderWithLocalization(<Harness />);
  writeNote('Reader thought');
  view.rerender(<Harness nodeId="other-pdf" />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  view.rerender(<Harness />);
  expect(screen.getByRole('textbox')).toHaveValue('Reader thought');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
});
