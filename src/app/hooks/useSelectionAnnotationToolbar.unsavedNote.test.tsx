import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { EditorContextMenu } from '../components/EditorContextMenu';

import { useSelectionAnnotationToolbar } from './useSelectionAnnotationToolbar';

vi.mock('../contextCommands', () => ({
  getSelectionCommandPayload: () => ({ entries: [], selectionText: 'Welcome' })
}));

const setContextMenu = vi.fn();
const noop = () => undefined;

function Surface({ existingNote, mode }: { existingNote?: string; mode: 'annotation-toolbar' | 'existing-highlight-toolbar' }) {
  useSelectionAnnotationToolbar({
    activeNodeId: 'node-1',
    editorRef: { current: { getSelectionRanges: () => [{ from: 0, to: 4 }] } as never },
    isTrashViewOpen: false,
    nodesById: {} as never,
    selectionToolbarEnabled: true,
    setContextMenu,
    trashedNodeIds: []
  });
  return (
    <>
      <div className="cm-editor" data-testid="editor">Body</div>
      <EditorContextMenu
        initialNoteOpen
        kind="selection"
        left={16}
        mode={mode}
        onClose={noop}
        onCopyImage={noop}
        onCreateCloze={noop}
        onCreateClozeFromPayload={() => null}
        onCreateHighlight={noop}
        onCreateHighlightFromPayload={() => null}
        onCreateNote={noop}
        onCutImage={noop}
        onDeleteExistingHighlight={noop}
        onDeleteImage={noop}
        onExportImage={noop}
        onOpenExistingHighlight={noop}
        top={24}
        {...(existingNote === undefined ? {} : { existingNote })}
      />
    </>
  );
}

function clickBody() {
  const editor = screen.getByTestId('editor');
  fireEvent.pointerDown(editor, { button: 0 });
  fireEvent.mouseDown(editor, { button: 0 });
  fireEvent.mouseUp(editor, { button: 0 });
  fireEvent.click(editor, { button: 0 });
}

beforeEach(() => setContextMenu.mockClear());

it.each([
  ['annotation-toolbar', undefined],
  ['existing-highlight-toolbar', 'Old note']
] as const)('keeps a note being written in the %s when the body is used', (mode, existingNote) => {
  renderWithLocalization(<Surface mode={mode} {...(existingNote ? { existingNote } : {})} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Reader thought' } });
  clickBody();
  fireEvent.keyDown(screen.getByTestId('editor'), { key: 'Backspace' });
  expect(setContextMenu).not.toHaveBeenCalled();
});

it('still closes an untouched note on a click elsewhere', () => {
  renderWithLocalization(<Surface existingNote="Old note" mode="existing-highlight-toolbar" />);
  fireEvent.mouseDown(screen.getByTestId('editor'), { button: 0 });
  expect(setContextMenu).toHaveBeenCalledWith(null);
});
