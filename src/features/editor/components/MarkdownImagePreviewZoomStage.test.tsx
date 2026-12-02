import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MarkdownImagePreviewZoomStage } from './MarkdownImagePreviewZoomStage';

describe('MarkdownImagePreviewZoomStage', () => {
  it('pans a zoomed image by dragging without dismissing the preview', () => {
    const onClick = vi.fn();
    render(
      <MarkdownImagePreviewZoomStage className="stage" onClick={onClick}>
        {({ style }) => <div data-image-preview-content style={style}><img alt="Cover" src="cover.png" /></div>}
      </MarkdownImagePreviewZoomStage>
    );
    const image = screen.getByRole('img', { name: 'Cover' });
    const stage = image.closest('.stage') as HTMLDivElement;
    stage.setPointerCapture = vi.fn();
    stage.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
    image.getBoundingClientRect = () => new DOMRect(-500, -400, 2000, 1600);
    const content = image.parentElement as HTMLElement;

    act(() => {
      image.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -200 }));
    });
    const before = content.style.translate;
    fireEvent.pointerDown(image, { button: 0, clientX: 500, clientY: 400, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 560, clientY: 430, pointerId: 1 });
    fireEvent.pointerUp(stage, { clientX: 560, clientY: 430, pointerId: 1 });
    fireEvent.click(stage);

    expect(content.style.translate).not.toBe(before);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('lets a middle-button drag pan ahead of box selection on the image', () => {
    const boxSelect = vi.fn();
    render(
      <MarkdownImagePreviewZoomStage className="stage" onClick={vi.fn()}>
        {({ style }) => <div data-image-preview-content style={style}>
          <img alt="Cover" src="cover.png" onPointerDown={boxSelect} />
        </div>}
      </MarkdownImagePreviewZoomStage>
    );
    const image = screen.getByRole('img', { name: 'Cover' });
    const stage = image.closest('.stage') as HTMLDivElement;
    stage.setPointerCapture = vi.fn();
    stage.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
    image.getBoundingClientRect = () => new DOMRect(-500, -400, 2000, 1600);
    act(() => {
      image.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -200 }));
    });
    const content = image.parentElement as HTMLElement;
    const before = content.style.translate;

    fireEvent.pointerDown(image, { button: 1, clientX: 500, clientY: 400, pointerId: 2 });
    fireEvent.pointerMove(stage, { clientX: 560, clientY: 430, pointerId: 2 });
    fireEvent.pointerUp(stage, { pointerId: 2 });

    expect(content.style.translate).not.toBe(before);
    expect(boxSelect).not.toHaveBeenCalled();
  });
});
