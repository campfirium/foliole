import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarkdownTablePreviewZoomViewport } from './MarkdownTablePreviewZoomViewport';

const pair = (spread: number) => ({ touches: [{ clientX: 195 - spread, clientY: 300 }, { clientX: 195 + spread, clientY: 300 }] });

function renderViewport() {
  const { container } = render(<MarkdownTablePreviewZoomViewport minContentWidth={600}><table /></MarkdownTablePreviewZoomViewport>);
  const viewport = container.querySelector<HTMLElement>('[data-markdown-table-zoom-viewport]')!;
  return { content: viewport.firstElementChild as HTMLElement, viewport };
}

describe('MarkdownTablePreviewZoomViewport', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('starts a wide table at its minimum width and zooms with two fingers', () => {
    const { content, viewport } = renderViewport();
    expect(content.style.width).toBe('600px');

    fireEvent.touchStart(viewport, pair(50));
    fireEvent.touchMove(viewport, pair(100));
    expect(content.style.zoom).toBe('2');

    fireEvent.touchMove(viewport, pair(1000));
    expect(content.style.zoom).toBe('4');
  });

  it('stops zooming out once the whole width is visible', () => {
    const { content, viewport } = renderViewport();

    fireEvent.touchStart(viewport, pair(100));
    fireEvent.touchMove(viewport, pair(10));
    expect(content.style.zoom).toBe('0.6');
  });

  it('leaves a single finger to native scrolling', () => {
    const { content, viewport } = renderViewport();
    const oneFinger = { touches: [{ clientX: 100, clientY: 100 }] };

    fireEvent.touchStart(viewport, oneFinger);
    expect(fireEvent.touchMove(viewport, oneFinger)).toBe(true);
    expect(content.style.zoom).toBe('1');
  });
});
