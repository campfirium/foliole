import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';
import { MouseGestureSettingsProvider } from '../../settings/context/MouseGestureSettingsProvider';

const reveal = vi.fn();
let scrollTop = 0;
let position: number | null = 0;

vi.mock('../adapters/CodeMirrorEditorAdapter', () => ({
  CodeMirrorEditorAdapter: class {
    private content: string;
    constructor(_host: HTMLElement, options?: { initialContent?: string }) { this.content = options?.initialContent ?? ''; }
    destroy() {}
    getContent() { return this.content; }
    getPrimaryVisiblePosition() { return position; }
    getScrollMetrics() { return { clientHeight: 0, scrollHeight: 0, scrollTop }; }
    getScrollTop() { return scrollTop; }
    getSelection() { return { from: 0, to: 0 }; }
    onContentChange() { return () => undefined; }
    onScroll() { return () => undefined; }
    revealReadingPosition(next: number) { reveal(next); }
    setContent(content: string) { this.content = content; }
    setDiffDecorations() {}
    setHideTitleHeading() {}
    setNodeFrontmatter() {}
    setNodeId() {}
    setParagraphMarker() {}
    setScrollTop() {}
    setTextAnchorDecorations() {}
  }
}));

import { MarkdownEditor } from './MarkdownEditor';

type EditorProps = Partial<React.ComponentProps<typeof MarkdownEditor>>;

function switchMode(before: EditorProps, after: EditorProps = before) {
  const base = { nodeId: 'node-1', onChange: vi.fn(), value: 'Alpha\nBeta\nGamma' };
  const view = render(<MarkdownEditor key="preview" {...base} displayMode="preview" {...before} />, {
    wrapper: ({ children }) => (
      <LocalizationProvider>
        <MouseGestureSettingsProvider>{children}</MouseGestureSettingsProvider>
      </LocalizationProvider>
    )
  });
  view.rerender(<MarkdownEditor key="source" {...base} displayMode="source" {...after} />);
}

beforeEach(() => {
  reveal.mockClear();
  scrollTop = 400;
  position = 11;
});

it('reopens the same document at the line being read when a mode switch rebuilds the editor', () => {
  switchMode({});
  expect(reveal.mock.calls).toEqual([[11]]);
});

it('leaves a document at its start alone', () => {
  scrollTop = 0;
  switchMode({});
  expect(reveal).not.toHaveBeenCalled();
});

it('does not carry the line into another document', () => {
  switchMode({}, { nodeId: 'node-2' });
  switchMode({ nodeId: null }, { nodeId: null, value: 'Another external file' });
  expect(reveal).not.toHaveBeenCalled();
});

it('keeps the line of an external document, which has no node id', () => {
  switchMode({ nodeId: null });
  expect(reveal.mock.calls).toEqual([[11]]);
});

it('forgets the line once the editor is gone for good', async () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <LocalizationProvider><MouseGestureSettingsProvider>{children}</MouseGestureSettingsProvider></LocalizationProvider>
  );
  const editor = <MarkdownEditor nodeId="node-1" onChange={vi.fn()} value="Alpha" />;
  render(editor, { wrapper }).unmount();
  await Promise.resolve();
  render(editor, { wrapper });
  expect(reveal).not.toHaveBeenCalled();
});
