import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MarkdownImagePreviewZoomStage } from './MarkdownImagePreviewZoomStage';

function setup(editable: boolean) {
  const onClick = vi.fn();
  const boxSelect = vi.fn();
  render(
    <MarkdownImagePreviewZoomStage className="stage" editable={editable} onClick={onClick}>
      {({ panMode, setPanMode, style }) => <>
        <button onClick={() => setPanMode(!panMode)} type="button">hand</button>
        <div data-image-preview-content style={style}><img alt="Cover" src="cover.png" /></div>
      </>}
    </MarkdownImagePreviewZoomStage>
  );
  const image = screen.getByRole('img', { name: 'Cover' });
  image.addEventListener('pointerdown', boxSelect);
  const stage = image.closest('.stage') as HTMLDivElement;
  stage.setPointerCapture = vi.fn();
  stage.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 800);
  image.getBoundingClientRect = () => new DOMRect(-500, -400, 2000, 1600);
  const content = image.parentElement as HTMLElement;
  const zoomIn = () => act(() => {
    image.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -200 }));
  });
  const drag = () => {
    fireEvent.pointerDown(image, { button: 0, clientX: 500, clientY: 400, pointerId: 1 });
    fireEvent.pointerMove(stage, { clientX: 560, clientY: 430, pointerId: 1 });
    fireEvent.pointerUp(stage, { clientX: 560, clientY: 430, pointerId: 1 });
    fireEvent.click(stage);
  };
  return { boxSelect, content, drag, onClick, zoomIn };
}

describe('MarkdownImagePreviewZoomStage panning', () => {
  it('pans a zoomed read-only image with a plain drag without dismissing', () => {
    const { content, drag, onClick, zoomIn } = setup(false);
    zoomIn();
    const before = content.style.translate;
    drag();
    expect(content.style.translate).not.toBe(before);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('leaves a plain drag to box selection in an editable preview', () => {
    const { boxSelect, content, drag, zoomIn } = setup(true);
    zoomIn();
    const before = content.style.translate;
    drag();
    expect(content.style.translate).toBe(before);
    expect(boxSelect).toHaveBeenCalled();
  });

  it('pans ahead of box selection once the hand button is on', () => {
    const { boxSelect, content, drag, zoomIn } = setup(true);
    zoomIn();
    fireEvent.click(screen.getByRole('button', { name: 'hand' }));
    const before = content.style.translate;
    drag();
    expect(content.style.translate).not.toBe(before);
    expect(boxSelect).not.toHaveBeenCalled();
  });

  it('pans while Space is held and stops when it is released', () => {
    const { boxSelect, content, drag, zoomIn } = setup(true);
    zoomIn();
    fireEvent.keyDown(window, { code: 'Space' });
    const before = content.style.translate;
    drag();
    expect(content.style.translate).not.toBe(before);
    expect(boxSelect).not.toHaveBeenCalled();
    fireEvent.keyUp(window, { code: 'Space' });
    drag();
    expect(boxSelect).toHaveBeenCalled();
  });
});
