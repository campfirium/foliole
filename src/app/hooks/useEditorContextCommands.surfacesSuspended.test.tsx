import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { FORMULA_CLOZE_CREATE_EVENT } from '../../features/formula-cloze/model/formulaClozeEvents';
import { IMAGE_CLOZE_CREATE_EVENT } from '../../features/image-cloze/model/imageClozeEvents';

import { useEditorContextCommands } from './useEditorContextCommands';

const FORMULA = '$E=mc^2$';
const IMAGE = '![Cover](asset://hash-1.png)';
const CONTENT = `Welcome ${FORMULA}\n\n${IMAGE}\n\nAfter`;

function hookArgs(
  surfacesSuspended: boolean,
  createFormulaClozeNode = vi.fn(() => 'formula-1'),
  createImageClozeNodes = vi.fn(() => ['image-1'])
) {
  const adapter = {
    getContent: vi.fn(() => CONTENT),
    getSelection: vi.fn(() => ({ from: 0, to: 7 })),
    getSelectionRanges: vi.fn(() => [{ from: 0, to: 7 }])
  };
  return {
    activeNode: { id: 'node-1', content: CONTENT, title: CONTENT } as never,
    activeNodeId: 'node-1',
    createChildNode: vi.fn(() => 'child-note'),
    createFormulaClozeNode,
    createImageClozeNodes,
    createHighlightNodeFromSelection: vi.fn(() => 'highlight-1'),
    createQANodeFromSelection: vi.fn(() => 'qa-1'),
    deleteEditorAnnotationNodes: vi.fn(),
    deleteImageClozeRegion: vi.fn(),
    editorRef: { current: adapter } as never,
    flushPendingEditorDraft: vi.fn(() => false),
    isTrashViewOpen: false,
    nodesById: { 'node-1': { id: 'node-1', content: CONTENT, title: CONTENT } } as never,
    onExitImmersiveMode: vi.fn(),
    onSelectNode: vi.fn(),
    surfacesSuspended,
    trashedNodeIds: [],
    updateNodeContent: vi.fn()
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

/** A mouse release over an editor, as when text is selected in the Feed reader above the library. */
function releaseOverEditor() {
  const editor = document.createElement('div');
  editor.className = 'cm-editor';
  const span = document.createElement('span');
  span.textContent = 'Welcome';
  editor.append(span);
  document.body.append(editor);
  act(() => {
    span.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 40, clientY: 40 }));
  });
}

it('opens the library selection toolbar while no other layer owns selections', () => {
  const { result } = renderHook(() => useEditorContextCommands(hookArgs(false)));
  releaseOverEditor();
  expect(result.current.contextMenu).toMatchObject({ mode: 'annotation-toolbar' });
});

it('leaves selections to Feed while it is open, even with text still selected in the library document', () => {
  const { result } = renderHook(() => useEditorContextCommands(hookArgs(true)));
  releaseOverEditor();
  expect(result.current.contextMenu).toBeNull();
});

function dispatchFormulaAndImageClozeEvents() {
  const formulaFrom = CONTENT.indexOf(FORMULA);
  const imageFrom = CONTENT.indexOf(IMAGE);
  act(() => {
    window.dispatchEvent(new CustomEvent(FORMULA_CLOZE_CREATE_EVENT, { detail: {
      display: 'inline',
      formulaRange: { from: formulaFrom, to: formulaFrom + FORMULA.length },
      formulaSource: FORMULA,
      occurrenceKey: `inline:${formulaFrom}:${formulaFrom + FORMULA.length}:E=mc^2`,
      selection: {
        algorithm: 'katex-dom-leaf-v1',
        fallbackRect: { height: 0.4, width: 0.3, x: 0.1, y: 0.2 },
        leaves: [{ path: [0], structureFingerprint: 'mord', textFingerprint: 'E=mc2' }]
      }
    } }));
    window.dispatchEvent(new CustomEvent(IMAGE_CLOZE_CREATE_EVENT, { detail: {
      attachmentId: 'hash-1',
      imageRange: { from: imageFrom, to: imageFrom + IMAGE.length },
      regions: [{ answer: '', attachmentId: 'hash-1', height: 0.2, id: 'region-1', width: 0.3, x: 0.1, y: 0.2 }]
    } }));
  });
}

it.each([
  { calls: 1, state: 'closed', suspended: false },
  { calls: 0, state: 'open', suspended: true }
])('writes formula and image clozes into the library document only while Feed is $state', ({ calls, suspended }) => {
  const createFormulaClozeNode = vi.fn(() => 'formula-1');
  const createImageClozeNodes = vi.fn(() => ['image-1']);
  renderHook(() => useEditorContextCommands(hookArgs(suspended, createFormulaClozeNode, createImageClozeNodes)));
  dispatchFormulaAndImageClozeEvents();
  expect(createFormulaClozeNode).toHaveBeenCalledTimes(calls);
  expect(createImageClozeNodes).toHaveBeenCalledTimes(calls);
});
