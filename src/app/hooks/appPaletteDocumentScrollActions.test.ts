import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { closeFeedView, openFeedView, setActiveFeedReaderAdapter } from '../components/feed/feedViewStore';
import { useRegisterPdfEdgeRequest } from '../components/pdfSurfaceRegistration';

import { canScrollCurrentDocument, createPaletteDocumentScrollActions } from './appPaletteDocumentScrollActions';

afterEach(() => {
  closeFeedView();
});

function createEditor(metrics: { clientHeight: number; scrollHeight: number; scrollTop: number }) {
  return {
    getScrollMetrics: vi.fn(() => metrics),
    setScrollTop: vi.fn()
  } as unknown as EditorAdapter;
}

describe('createPaletteDocumentScrollActions', () => {
  it('scrolls the current editor through the shared command action', () => {
    const editor = createEditor({ clientHeight: 300, scrollHeight: 1200, scrollTop: 400 });
    const actions = createPaletteDocumentScrollActions({ current: editor });
    expect(actions.scrollDocumentTop()).toBe(true);
    expect(actions.scrollDocumentBottom()).toBe(true);
    expect(editor.setScrollTop).toHaveBeenNthCalledWith(1, 0);
    expect(editor.setScrollTop).toHaveBeenNthCalledWith(2, 900);
  });

  it('fails closed without a scrollable main document editor', () => {
    expect(createPaletteDocumentScrollActions({ current: null }).scrollDocumentTop()).toBe(false);
    const editor = createEditor({ clientHeight: 300, scrollHeight: 300, scrollTop: 0 });
    expect(createPaletteDocumentScrollActions({ current: editor }).scrollDocumentBottom()).toBe(
      false
    );
    expect(editor.setScrollTop).not.toHaveBeenCalled();
  });

  it('does not scroll the hidden Main editor while Feed is open without a Feed reader', () => {
    const mainEditor = createEditor({ clientHeight: 300, scrollHeight: 1200, scrollTop: 400 });
    const actions = createPaletteDocumentScrollActions({ current: mainEditor });
    openFeedView();

    expect(actions.scrollDocumentTop()).toBe(false);
    expect(actions.scrollDocumentBottom()).toBe(false);
    expect(mainEditor.setScrollTop).not.toHaveBeenCalled();
  });

  it('scrolls the active Feed reader instead of the hidden Main editor while Feed is open', () => {
    const mainEditor = createEditor({ clientHeight: 300, scrollHeight: 1200, scrollTop: 400 });
    const feedReader = createEditor({ clientHeight: 300, scrollHeight: 1500, scrollTop: 500 });
    const actions = createPaletteDocumentScrollActions({ current: mainEditor });
    openFeedView();
    setActiveFeedReaderAdapter(feedReader);

    expect(actions.scrollDocumentTop()).toBe(true);
    expect(actions.scrollDocumentBottom()).toBe(true);
    expect(feedReader.setScrollTop).toHaveBeenNthCalledWith(1, 0);
    expect(feedReader.setScrollTop).toHaveBeenNthCalledWith(2, 1200);
    expect(mainEditor.setScrollTop).not.toHaveBeenCalled();
  });

  it('moves the visible PDF to its edges and leaves it alone once hidden or behind Feed', () => {
    const requestEdge = vi.fn();
    const actions = createPaletteDocumentScrollActions({ current: null });
    const view = renderHook(({ visible }) => useRegisterPdfEdgeRequest(requestEdge, visible), {
      initialProps: { visible: true }
    });

    expect(canScrollCurrentDocument(null)).toBe(true);
    expect(actions.scrollDocumentBottom()).toBe(true);
    expect(actions.scrollDocumentTop()).toBe(true);
    expect(requestEdge.mock.calls).toEqual([['end'], ['start']]);

    openFeedView();
    expect(actions.scrollDocumentTop()).toBe(false);
    closeFeedView();
    view.rerender({ visible: false });
    expect(canScrollCurrentDocument(null)).toBe(false);
    expect(actions.scrollDocumentTop()).toBe(false);
    expect(requestEdge).toHaveBeenCalledTimes(2);
  });
});
