import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { getPdfAnchorLocators } from '../../features/nodes/model/nodeTypes';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { renderSelectionOverlay } from './PdfPageOverlays';
import { PdfSelectionContextMenu, usePdfSelectionContextMenu } from './PdfSelectionContextMenu';

function SelectionSurface() {
  const menu = usePdfSelectionContextMenu({ nodeId: 'pdf-node', onCreateHighlightFromSelection: vi.fn() });
  const locator = menu.selectionOverlayLocator;
  return (
    <div data-pdf-page-number="1" data-testid="selection-surface" ref={(element) => { menu.surfaceRef.current = element; }}>
      <span>Both selected columns</span>
      {renderSelectionOverlay(getPdfAnchorLocators(locator)[0] ? { ...getPdfAnchorLocators(locator)[0]!, id: 'selection' } : null, 12)}
    </div>
  );
}

it('updates visible selection coverage while dragging and clears it when selection collapses', () => {
  render(<SelectionSurface />);
  const surface = screen.getByTestId('selection-surface');
  surface.getBoundingClientRect = () => new DOMRect(0, 0, 600, 800);
  const text = surface.querySelector('span')?.firstChild;
  const selection = window.getSelection();
  if (!text || !selection) throw new Error('Selection unavailable');
  fireEvent.mouseDown(surface, { button: 0 });
  selection.setBaseAndExtent(text, 0, text, 4);
  const range = selection.getRangeAt(0);
  Object.defineProperty(range, 'getClientRects', { value: () => [new DOMRect(40, 60, 100, 14)] });
  fireEvent(document, new Event('selectionchange'));
  const firstCoverage = screen.getByTestId('pdf-selection-rect').getAttribute('d');
  selection.removeAllRanges();
  fireEvent(document, new Event('selectionchange'));
  expect(screen.queryByTestId('pdf-selection-rect')).toBeNull();

  selection.setBaseAndExtent(text, 0, text, text.textContent?.length ?? 0);
  Object.defineProperty(selection.getRangeAt(0), 'getClientRects', {
    value: () => [new DOMRect(40, 60, 100, 14), new DOMRect(330, 60, 160, 14)]
  });
  fireEvent(document, new Event('selectionchange'));
  expect(screen.getByTestId('pdf-selection-rect').getAttribute('d')).not.toBe(firstCoverage);
  expect(selection.toString()).toBe('Both selected columns');

  fireEvent.mouseUp(surface, { button: 0 });
  selection.removeAllRanges();
  fireEvent(document, new Event('selectionchange'));
  expect(screen.getByTestId('pdf-selection-rect')).toBeInTheDocument();
  fireEvent.keyUp(surface, { key: 'Escape' });
  expect(screen.queryByTestId('pdf-selection-rect')).toBeNull();
});

it('keeps a PDF text selection visible while its annotation toolbar is open', () => {
  const locator = { id: 'selection', page: 1, x: 0.25, y: 0.5 };
  const { result } = renderHook(() => usePdfSelectionContextMenu({
    nodeId: 'pdf-node',
    onCreateHighlightFromSelection: vi.fn()
  }));

  act(() => {
    result.current.openSelectionToolbar({
      locator,
      selectionText: 'Selected PDF text'
    }, { left: 100, top: 80 });
  });

  expect(result.current.selectionMenuState).toMatchObject({ selectionText: 'Selected PDF text' });
  expect(result.current.selectionOverlayLocator).toEqual(locator);

  act(() => result.current.closeSelectionMenu());
  expect(result.current.selectionOverlayLocator).toBeUndefined();
});

function PdfNoteHarness() {
  const menu = usePdfSelectionContextMenu({ nodeId: 'pdf-node', onCreateHighlightFromSelection: undefined });
  return (
    <>
      <button onClick={() => {
        menu.openSelectionToolbar({
          locator: { page: 1, x: 0.25, y: 0.5 },
          selectionText: 'Selected PDF text'
        }, { left: 100, top: 80 });
        menu.setNoteOpen(true);
      }}>Draft note</button>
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

it('keeps a PDF text annotation read-only until the submitted note is acknowledged', async () => {
  const createHighlight = useWorkspaceStore.getState().createHighlightNodeFromSelection;
  const receipt = Promise.withResolvers<string>();
  const write = vi.fn(() => receipt.promise);
  useWorkspaceStore.setState({ createHighlightNodeFromSelection: write });
  try {
    renderWithLocalization(<PdfNoteHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Draft note' }));
    const input = screen.getByRole('textbox');
    expect(input).toHaveProperty('readOnly', false);
    fireEvent.change(input, { target: { value: 'PDF note' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(write).toHaveBeenCalledExactlyOnceWith('pdf-node', expect.stringContaining('PDF note'), expect.any(String), expect.anything());
    expect(input).toHaveProperty('readOnly', true);
    receipt.resolve('created-note');
    await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument());
  } finally {
    useWorkspaceStore.setState({ createHighlightNodeFromSelection: createHighlight });
  }
});
