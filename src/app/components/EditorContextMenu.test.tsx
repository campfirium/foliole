import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, it, expect, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { EditorContextMenu } from './EditorContextMenu';

function createLongClozePayload() {
  return {
    anchorId: 'anchor-1',
    clozeContent: 'A'.repeat(501),
    entries: [{
      anchorId: 'anchor-1',
      clozeContent: 'A'.repeat(501),
      locator: { from: 0, originalText: 'Selected text that should be a highlight', to: 39 },
      range: { from: 0, to: 39 },
      selectionText: 'Selected text that should be a highlight'
    }],
    parentNodeId: 'node-1',
    selectionText: 'Selected text that should be a highlight'
  };
}

function requiredActionProps(overrides: Record<string, unknown> = {}) {
  return {
    onClose: vi.fn(),
    onCopyImage: vi.fn(),
    onCreateCloze: vi.fn(),
    onCreateClozeFromPayload: vi.fn(),
    onCreateHighlight: vi.fn(),
    onCreateHighlightFromPayload: vi.fn(),
    onCreateNote: vi.fn(),
    onDeleteExistingHighlight: vi.fn(),
    onOpenExistingHighlight: vi.fn(),
    onCutImage: vi.fn(),
    onDeleteImage: vi.fn(),
    onExportImage: vi.fn(),
    ...overrides
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

it('excerpts the current image from its context menu', () => {
  const payload = { ...createLongClozePayload(), imageRegions: [{ attachmentId: 'image', regions: [{ height: 1, id: 'region', width: 1, x: 0, y: 0 }] }] };
  const onCreateHighlightFromPayload = vi.fn();
  renderWithLocalization(
    <EditorContextMenu
      kind="image"
      left={16}
      selectionPayload={payload}
      top={24}
      {...requiredActionProps({ onCreateHighlightFromPayload })}
    />
  );

  const excerptItem = screen.getByRole('menuitem', { name: 'Excerpt image' });
  expect(excerptItem.closest('[data-annotation-toolbar="true"]')).not.toBeNull();
  fireEvent.pointerDown(excerptItem);
  fireEvent.click(excerptItem);
  expect(onCreateHighlightFromPayload).toHaveBeenCalledWith(payload);
  expect(screen.queryByRole('menuitem', { name: 'Cloze' })).toBeNull();
  expect(screen.getByRole('menuitem', { name: 'Copy image' })).toBeInTheDocument();
});

it('renders selection annotation actions as a floating toolbar', () => {
  renderWithLocalization(
    <EditorContextMenu
      kind="selection"
      left={16}
      mode="annotation-toolbar"
      notePanelLeft={48}
      notePanelTop={96}
      top={24}
      {...requiredActionProps()}
    />
  );

  expect(screen.getByRole('toolbar')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Highlight' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add Annotation' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cloze' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
});

it('opens clean formatting settings from the editor context menu', () => {
  const onConfigureFormatCleanup = vi.fn();
  renderWithLocalization(
    <EditorContextMenu
      kind="selection"
      left={16}
      mode="context-menu"
      top={24}
      {...requiredActionProps({ onConfigureFormatCleanup })}
    />
  );

  fireEvent.click(screen.getByRole('menuitem', { name: 'Clean formatting...' }));
  expect(onConfigureFormatCleanup).toHaveBeenCalledTimes(1);
});

it('shows an app panel before creating a long cloze front', () => {
  const onCreateCloze = vi.fn();
  const onCreateHighlight = vi.fn();
  const onCreateClozeFromPayload = vi.fn();
  const onCreateHighlightFromPayload = vi.fn();

  renderWithLocalization(
    <EditorContextMenu
      kind="selection"
      left={16}
      mode="annotation-toolbar"
      notePanelLeft={48}
      notePanelTop={96}
      selectionPayload={createLongClozePayload()}
      top={24}
      {...requiredActionProps({
        onCreateCloze,
        onCreateClozeFromPayload,
        onCreateHighlight,
        onCreateHighlightFromPayload
      })}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Cloze' }));

  expect(screen.getByText('This cloze would have a very long question')).toBeInTheDocument();
  expect(screen.queryByText(/foliole/i)).toBeNull();

  expect(onCreateClozeFromPayload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Create anyway' }));
  expect(onCreateClozeFromPayload).toHaveBeenCalledWith(createLongClozePayload(), { skipGuard: true });
  expect(onCreateCloze).not.toHaveBeenCalled();
  expect(onCreateHighlight).not.toHaveBeenCalled();
  expect(onCreateHighlightFromPayload).not.toHaveBeenCalled();
});

it('saves note text from the floating note panel while it is written', () => {
  const onCreateNote = vi.fn(async () => 'note-1');
  const onClose = vi.fn();
  renderWithLocalization(
    <EditorContextMenu
      kind="selection"
      left={16}
      mode="annotation-toolbar"
      notePanelLeft={48}
      notePanelTop={96}
      top={24}
      {...requiredActionProps({ onClose, onCreateNote })}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Add Annotation' }));
  const noteInput = screen.getByPlaceholderText('Add an annotation...');
  expect(noteInput.closest('[data-annotation-toolbar="true"]')).toHaveStyle({ left: '48px', top: '96px' });
  fireEvent.change(noteInput, { target: { value: 'My note' } });

  expect(onCreateNote).toHaveBeenCalledExactlyOnceWith('My note');
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('renders existing highlight actions without cloze', () => {
  const onDeleteExistingHighlight = vi.fn();
  const onOpenExistingHighlight = vi.fn();
  renderWithLocalization(
    <EditorContextMenu
      kind="selection"
      left={16}
      mode="existing-highlight-toolbar"
      top={24}
      {...requiredActionProps({ onDeleteExistingHighlight, onOpenExistingHighlight })}
    />
  );

  expect(screen.getByRole('button', { name: 'Close Highlight' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add Annotation' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Cloze' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Close Highlight' }));
  expect(onDeleteExistingHighlight).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(onOpenExistingHighlight).toHaveBeenCalledTimes(1);
});

it('prefills an existing excerpt comment and keeps the toolbar when nothing was written', () => {
  const onClose = vi.fn();
  renderWithLocalization(
    <EditorContextMenu
      existingNote="First thought"
      kind="selection"
      left={16}
      mode="existing-highlight-toolbar"
      top={24}
      {...requiredActionProps({ onClose })}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Add Annotation' }));
  expect(screen.getByPlaceholderText('Add an annotation...')).toHaveValue('First thought');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByPlaceholderText('Add an annotation...')).not.toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});
