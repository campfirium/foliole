import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { DocumentOutlineLayer } from './DocumentOutlineLayer';
import { isDocumentOutlinePinnedOpen, requestDocumentOutline } from './documentOutlineRequests';
import { handleImmersiveKeydown } from './immersiveReadingKeydown';
import type { ImmersiveKeydownSource } from './immersiveReadingKeydownTypes';

// Real DOMRect fields are prototype getters (not own properties), so mock them the same way.
function domRect(left: number, right: number, top: number, bottom: number) {
  return Object.create({
    get bottom() { return bottom; },
    get height() { return bottom - top; },
    get left() { return left; },
    get right() { return right; },
    get top() { return top; },
    get width() { return right - left; }
  }) as DOMRect;
}

function renderOutline(onRevealPosition = vi.fn()) {
  renderWithLocalization(
    <DocumentOutlineLayer
      content={'# Title\n## Section\n## Later'}
      documentMaxWidth={860}
      onRevealPosition={onRevealPosition}
      onResolveDocumentPositionAtViewportY={() => 0}
    />
  );
  const zone = screen.getByLabelText('Document outline hover zone');
  const host = zone.parentElement!;
  // Layer stops 12px short of the pane edge; the strip in between is the scrollbar column.
  vi.spyOn(zone, 'getBoundingClientRect').mockReturnValue(domRect(100, 200, 0, 400));
  vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(domRect(0, 212, 0, 400));
  return { host };
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function isOutlineOpen() {
  return screen.getByLabelText('Topic outline').parentElement!.getAttribute('aria-hidden') === 'false';
}

function pressImmersiveKey(key: string) {
  const event = new KeyboardEvent('keydown', { cancelable: true, key });
  const toggleImmersiveReading = vi.fn();
  act(() => {
    handleImmersiveKeydown({
      canToggleImmersiveMode: true,
      event,
      getReadingSelection: () => null,
      isImmersiveEditing: false,
      markNextProgrammaticScroll: vi.fn(),
      props: { editorAdapterRef: { current: null }, isImmersiveMode: true } as unknown as ImmersiveKeydownSource,
      setIsImmersiveEditing: vi.fn(),
      setIsShortcutsOverlayOpen: vi.fn(),
      setReadingSelection: vi.fn(),
      toggleImmersiveReading,
      toggleShortcuts: undefined
    });
  });
  return { event, toggleImmersiveReading };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('DocumentOutlineLayer pointer tolerance', () => {
  it('stays open when the pointer overshoots into the pane edge strip', () => {
    vi.useFakeTimers();
    const { host } = renderOutline();
    fireEvent.mouseMove(host, { clientX: 190, clientY: 200 });
    advance(120);
    expect(isOutlineOpen()).toBe(true);

    fireEvent.mouseMove(host, { clientX: 210, clientY: 200 });
    advance(500);
    expect(isOutlineOpen()).toBe(true);

    // The pane splitter sits just outside the pane; landing on it is still an overshoot.
    fireEvent.mouseLeave(host);
    fireEvent.mouseMove(document.body, { clientX: 230, clientY: 200 });
    advance(500);
    expect(isOutlineOpen()).toBe(true);

    fireEvent.mouseMove(document.body, { clientX: 320, clientY: 200 });
    advance(220);
    expect(isOutlineOpen()).toBe(false);
  });

  it('opens when the pointer slams into the pane edge strip or just past it', () => {
    vi.useFakeTimers();
    const { host } = renderOutline();
    fireEvent.mouseMove(host, { clientX: 210, clientY: 200 });
    advance(120);
    expect(isOutlineOpen()).toBe(true);

    fireEvent.mouseMove(host, { clientX: 40, clientY: 200 });
    advance(220);
    expect(isOutlineOpen()).toBe(false);

    // Further right is the neighbouring sidebar, which must not summon the outline.
    fireEvent.mouseMove(document.body, { clientX: 240, clientY: 200 });
    advance(500);
    expect(isOutlineOpen()).toBe(false);

    // The pane splitter just past the edge still does.
    fireEvent.mouseMove(document.body, { clientX: 218, clientY: 200 });
    advance(120);
    expect(isOutlineOpen()).toBe(true);
  });

  it('does not open from the edge strip while a mouse button is held', () => {
    vi.useFakeTimers();
    const { host } = renderOutline();
    fireEvent.mouseMove(host, { buttons: 1, clientX: 210, clientY: 200 });
    advance(500);
    expect(isOutlineOpen()).toBe(false);
  });

  it('keeps the outline open when the pointer returns within the close grace period', () => {
    vi.useFakeTimers();
    const { host } = renderOutline();
    fireEvent.mouseMove(host, { clientX: 190, clientY: 200 });
    advance(120);

    fireEvent.mouseMove(host, { clientX: 40, clientY: 200 });
    advance(100);
    expect(isOutlineOpen()).toBe(true);
    fireEvent.mouseMove(host, { clientX: 150, clientY: 200 });
    advance(500);
    expect(isOutlineOpen()).toBe(true);

    fireEvent.mouseMove(host, { clientX: 40, clientY: 200 });
    advance(220);
    expect(isOutlineOpen()).toBe(false);
  });
});

describe('DocumentOutlineLayer list edge', () => {
  it('does not flash closed when the pointer crosses the edge of the outline list', () => {
    vi.useFakeTimers();
    const { host } = renderOutline();
    fireEvent.mouseMove(host, { clientX: 190, clientY: 200 });
    advance(120);
    expect(isOutlineOpen()).toBe(true);

    // The list stops short of the pane edge, so crossing it to the right leaves the list but not the hover region.
    const zone = screen.getByLabelText('Document outline hover zone');
    fireEvent.mouseLeave(zone);
    fireEvent.mouseMove(host, { clientX: 205, clientY: 200 });
    expect(isOutlineOpen()).toBe(true);
    advance(500);
    expect(isOutlineOpen()).toBe(true);
  });
});

describe('DocumentOutlineLayer keyboard open', () => {
  it('opens with C in immersive reading and ignores pointer leave', () => {
    vi.useFakeTimers();
    const { host } = renderOutline();

    const { event } = pressImmersiveKey('c');
    expect(event.defaultPrevented).toBe(true);
    expect(isOutlineOpen()).toBe(true);
    expect(isDocumentOutlinePinnedOpen()).toBe(true);

    fireEvent.mouseMove(host, { clientX: 20, clientY: 200 });
    fireEvent.mouseLeave(host);
    advance(1000);
    expect(isOutlineOpen()).toBe(true);

    pressImmersiveKey('c');
    expect(isOutlineOpen()).toBe(false);
  });

  it('closes on Escape without leaving immersive reading', () => {
    vi.useFakeTimers();
    renderOutline();
    pressImmersiveKey('c');

    const { toggleImmersiveReading } = pressImmersiveKey('Escape');

    expect(isOutlineOpen()).toBe(false);
    expect(toggleImmersiveReading).not.toHaveBeenCalled();
  });

  it('closes when reading resumes with Space', () => {
    vi.useFakeTimers();
    renderOutline();
    pressImmersiveKey('c');

    pressImmersiveKey(' ');

    expect(isOutlineOpen()).toBe(false);
  });

  it('closes after jumping to a heading or clicking elsewhere', () => {
    vi.useFakeTimers();
    const onRevealPosition = vi.fn();
    renderOutline(onRevealPosition);
    act(() => requestDocumentOutline('toggle'));

    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(onRevealPosition).toHaveBeenCalled();
    expect(isOutlineOpen()).toBe(false);

    act(() => requestDocumentOutline('toggle'));
    expect(isOutlineOpen()).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(isOutlineOpen()).toBe(false);
  });
});
