import { act, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';
import { MouseGestureSettingsProvider } from '../../settings/context/MouseGestureSettingsProvider';

const mockSetContent = vi.fn();
const mockSetNodeId = vi.fn();
const mockSetScrollTop = vi.fn();
const mockSetTextAnchorDecorations = vi.fn();
let currentContent = '';

vi.mock('../adapters/CodeMirrorEditorAdapter', () => ({
  CodeMirrorEditorAdapter: class {
    constructor(_host: HTMLElement, options?: { initialContent?: string }) {
      currentContent = options?.initialContent ?? '';
    }
    destroy() {}
    focus() {}
    getContent() { return currentContent; }
    getDocumentPositionAtViewportY() { return 0; }
    getLineBlockHeight() { return 24; }
    getScrollMetrics() { return { clientHeight: 0, scrollHeight: 0, scrollTop: 0 }; }
    getScrollTop() { return 0; }
    getSelection() { return { from: 0, to: 0 }; }
    onContentChange() { return () => undefined; }
    onScroll() { return () => undefined; }
    replaceRange() {}
    replaceSelection() {}
    restoreSelection() {}
    revealSelection() {}
    setNodeFrontmatter() {}
    setContent(content: string) { currentContent = content; mockSetContent(content); }
    setDiffDecorations() {}
    setHideTitleHeading() {}
    setNodeId(nodeId: string | null) { mockSetNodeId(nodeId); }
    setParagraphMarker() {}
    setScrollTop(scrollTop: number) { mockSetScrollTop(scrollTop); }
    setSelection() {}
    setTextAnchorDecorations(textAnchorDecorations: unknown) { mockSetTextAnchorDecorations(textAnchorDecorations); }
  }
}));

import { MarkdownEditor } from './MarkdownEditor';

function renderWithProvider(ui: React.ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <LocalizationProvider>
        <MouseGestureSettingsProvider>{children}</MouseGestureSettingsProvider>
      </LocalizationProvider>
    )
  });
}

it('applies node-switch text anchor decorations only after the new content is in place', () => {
  vi.useFakeTimers();
  const requestAnimationFrameSpy = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
  const cancelAnimationFrameSpy = vi
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation((handle: number) => window.clearTimeout(handle));

  try {
    const onChange = vi.fn();
    const view = renderWithProvider(
      <MarkdownEditor nodeId="node-child" onChange={onChange} textAnchorDecorations={[]} value="Beta" />
    );

    mockSetContent.mockClear();
    mockSetTextAnchorDecorations.mockClear();

    act(() => {
      view.rerender(
        <MarkdownEditor
          nodeId="node-parent"
          onChange={onChange}
          textAnchorDecorations={[{ from: 6, kind: 'highlight', to: 10 }]}
          value="Alpha Beta Gamma"
        />
      );
    });

    expect(mockSetContent).toHaveBeenCalledWith('Alpha Beta Gamma');
    expect(mockSetTextAnchorDecorations).not.toHaveBeenCalled();

    act(() => {
      vi.runAllTimers();
    });

    expect(mockSetTextAnchorDecorations).toHaveBeenCalledWith([{ from: 6, kind: 'highlight', to: 10 }]);
  } finally {
    requestAnimationFrameSpy.mockRestore();
    cancelAnimationFrameSpy.mockRestore();
    vi.useRealTimers();
  }
});

it('flushes the previous node id before applying switched node content', () => {
  const onChange = vi.fn();
  const view = renderWithProvider(
    <MarkdownEditor nodeId="node-1" onChange={onChange} textAnchorDecorations={[]} value="Alpha draft" />
  );

  mockSetContent.mockClear();
  mockSetNodeId.mockClear();

  act(() => {
    view.rerender(
      <MarkdownEditor
        nodeId="node-2"
        onChange={onChange}
        textAnchorDecorations={[]}
        value="Beta body"
      />
    );
  });

  expect(mockSetNodeId).toHaveBeenCalledWith('node-2');
  expect(mockSetContent).toHaveBeenCalledWith('Beta body');
  expect(mockSetNodeId.mock.invocationCallOrder[0]).toBeLessThan(
    mockSetContent.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY
  );
});

it('drops the previous document scroll position when the node switches, after the new content is in place', () => {
  const onChange = vi.fn();
  const view = renderWithProvider(
    <MarkdownEditor nodeId="node-1" onChange={onChange} textAnchorDecorations={[]} value="Alpha draft" />
  );

  mockSetContent.mockClear();
  mockSetScrollTop.mockClear();

  act(() => {
    view.rerender(
      <MarkdownEditor nodeId="node-2" onChange={onChange} textAnchorDecorations={[]} value="Beta body" />
    );
  });

  expect(mockSetScrollTop).toHaveBeenCalledWith(0);
  expect(mockSetContent.mock.invocationCallOrder[0]).toBeLessThan(mockSetScrollTop.mock.invocationCallOrder[0]!);
});

it('keeps the scroll position when the same node only changes its content', () => {
  const onChange = vi.fn();
  const view = renderWithProvider(
    <MarkdownEditor nodeId="node-1" onChange={onChange} textAnchorDecorations={[]} value="Alpha draft" />
  );

  mockSetScrollTop.mockClear();

  act(() => {
    view.rerender(
      <MarkdownEditor nodeId="node-1" onChange={onChange} textAnchorDecorations={[]} value="Alpha draft edited" />
    );
  });

  expect(mockSetScrollTop).not.toHaveBeenCalled();
});
