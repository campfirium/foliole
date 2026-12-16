import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import type { MarkdownEditorProps } from '../../features/editor/components/markdownEditorTypes';

import { MarkdownEditorWithContextMenu } from './MarkdownEditorWithContextMenu';

const adapter = {
  getContent: () => 'Outside text',
  getSelection: () => ({ from: 0, to: 7 }),
  getSelectionRanges: () => [{ from: 0, to: 7 }],
  focus: () => undefined,
  setSelectionRanges: () => undefined
} as unknown as EditorAdapter;

vi.mock('../../features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: function MockEditor(props: MarkdownEditorProps) {
    const { onReady } = props;
    useEffect(() => onReady?.(adapter), [onReady]);
    return <div data-testid="editor" onContextMenu={props.onContextMenu} />;
  }
}));

beforeEach(() => window.localStorage.clear());

vi.mock('../../shared/platform/runtime', async (importOriginal) => ({
  ...await importOriginal<object>(),
  isDesktopRuntime: () => true
}));

it.each([true, false])('offers Clean formatting only on editable text (readOnly: %s)', (readOnly) => {
  render(<MarkdownEditorWithContextMenu nodeId={null} onChange={vi.fn()} readOnly={readOnly} value="Outside text" />);
  fireEvent.contextMenu(screen.getByTestId('editor'));
  expect(screen.getByRole('menu')).toBeInTheDocument();
  expect(screen.queryAllByRole('menuitem', { name: 'Clean formatting...' })).toHaveLength(readOnly ? 0 : 1);
});

it.each([true, false])('offers sending the article only on article surfaces (article: %s)', (article) => {
  render(<MarkdownEditorWithContextMenu article={article} nodeId={null} onChange={vi.fn()} readOnly value="Outside text" />);
  fireEvent.contextMenu(screen.getByTestId('editor'));
  expect(screen.queryAllByRole('menuitem', { name: /Send/ })).toHaveLength(article ? 1 : 0);
});
