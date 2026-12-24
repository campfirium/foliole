import { fireEvent, screen } from '@testing-library/react';
import { createRef, useState } from 'react';
import { beforeAll, expect, it, vi } from 'vitest';

import { useReviewEditorEscapeBlur } from '../../features/editor/components/markdownEditorReviewEscape';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { LinkPanelStack } from './LinkPanelStack';
import { closeLinkPanel, type LinkPanelRecord } from './linkPanelState';

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    disconnect() {}
    observe() {}
    unobserve() {}
  });
});

function createPanel(id: string): LinkPanelRecord {
  return { canGoBack: false, canGoForward: false, currentUrl: `https://${id}.example.com/`, id, title: id };
}

const editorRef = createRef<HTMLDivElement>();

function Scene() {
  const [panels, setPanels] = useState([createPanel('first'), createPanel('second')]);
  useReviewEditorEscapeBlur({ enabled: false, rootRef: editorRef });
  return (
    <>
      <div className="markdown-editor-host" ref={editorRef}><textarea aria-label="editor" /></div>
      <LinkPanelStack
        anchorRootRef={editorRef}
        onClose={(id) => setPanels((current) => closeLinkPanel(current, id))}
        onStateChange={vi.fn()}
        panels={panels}
      />
    </>
  );
}

it('closes link panels on Escape, newest first, before leaving the editor', () => {
  renderWithLocalization(<Scene />);
  const editor = screen.getByLabelText('editor');
  editor.focus();

  fireEvent.keyDown(editor, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'second' })).not.toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'first' })).toBeInTheDocument();
  expect(editor).toHaveFocus();

  fireEvent.keyDown(editor, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(editor).toHaveFocus();

  fireEvent.keyDown(editor, { key: 'Escape' });
  expect(editor).not.toHaveFocus();
});

it('keeps link panels open while the reader clicks and works outside them', () => {
  renderWithLocalization(<Scene />);
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);
  expect(screen.getAllByRole('dialog')).toHaveLength(2);
});
