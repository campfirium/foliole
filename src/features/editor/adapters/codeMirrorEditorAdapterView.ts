import type { Compartment, Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { createEmptyDecorationsEffect } from './codeMirrorEditorAdapterSupport';
import {
  alignSelectionInViewport,
  isPositionNearViewportRatio,
  resolvePositionViewportTop
} from './codeMirrorEditorSelectionAlignment';
import type { EditorScrollEvent } from './EditorAdapter';

export { alignSelectionInViewport, isPositionNearViewportRatio, resolvePositionViewportTop };

export function revealEditorPosition(view: EditorView, position: number) {
  view.dispatch({
    effects: EditorView.scrollIntoView(position, { y: 'center' })
  });
  view.focus();
  alignSelectionInViewport(view, position);
}

const USER_SCROLL_INTENT_TIMEOUT_MS = 800;
const SCROLL_KEYS = new Set([
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'End',
  'Home',
  'PageDown',
  'PageUp',
  ' '
]);

function trackHeldPointer(scroller: HTMLElement, markIntent: () => void) {
  let held = false;
  const release = () => {
    if (!held) return;
    held = false;
    markIntent();
    window.removeEventListener('pointerup', release, true);
    window.removeEventListener('pointercancel', release, true);
    window.removeEventListener('pointermove', checkButtons, true);
    window.removeEventListener('blur', release);
  };
  const checkButtons = (event: PointerEvent) => {
    if (!event.buttons) release();
  };
  const press = () => {
    markIntent();
    held = true;
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('pointermove', checkButtons, true);
    window.addEventListener('blur', release);
  };
  scroller.addEventListener('pointerdown', press, { passive: true });
  return {
    held: () => held,
    dispose() {
      release();
      scroller.removeEventListener('pointerdown', press);
    }
  };
}

export function subscribeToEditorScroll(view: EditorView, listener: (event: EditorScrollEvent) => void) {
  let frameId: number | null = null;
  let userScrollIntentExpiresAt = 0;
  let pendingScrollWasUserInitiated = false;
  const markUserScrollIntent = () => {
    userScrollIntentExpiresAt = Date.now() + USER_SCROLL_INTENT_TIMEOUT_MS;
  };
  const drag = trackHeldPointer(view.scrollDOM, markUserScrollIntent);
  const isUserScrollIntentActive = () => drag.held() || Date.now() <= userScrollIntentExpiresAt;
  const handleKeyDown = (event: KeyboardEvent) => {
    if (!event.defaultPrevented && SCROLL_KEYS.has(event.key)) {
      markUserScrollIntent();
    }
  };
  const handleScroll = () => {
    pendingScrollWasUserInitiated = pendingScrollWasUserInitiated || isUserScrollIntentActive();
    if (frameId !== null) {
      return;
    }
    frameId = requestAnimationFrame(() => {
      const userInitiated = pendingScrollWasUserInitiated;
      frameId = null;
      pendingScrollWasUserInitiated = false;
      listener({ userInitiated });
    });
  };
  view.dom.addEventListener('keydown', handleKeyDown);
  view.scrollDOM.addEventListener('scroll', handleScroll, { passive: true });
  view.scrollDOM.addEventListener('touchmove', markUserScrollIntent, { passive: true });
  view.scrollDOM.addEventListener('wheel', markUserScrollIntent, { passive: true });
  return () => {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
    }
    view.dom.removeEventListener('keydown', handleKeyDown);
    drag.dispose();
    view.scrollDOM.removeEventListener('scroll', handleScroll);
    view.scrollDOM.removeEventListener('touchmove', markUserScrollIntent);
    view.scrollDOM.removeEventListener('wheel', markUserScrollIntent);
  };
}

export function subscribeToEditorResize(view: EditorView, listener: () => void) {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const observer = new ResizeObserver(listener);
  observer.observe(view.contentDOM);
  observer.observe(view.scrollDOM);
  return () => observer.disconnect();
}

export function resolvePreferredViewportX(rect: { left: number; right: number; width: number }) {
  const safeWidth = Math.max(rect.width, 0);
  const leftInset = Math.min(Math.max(safeWidth * 0.08, 24), Math.max(24, safeWidth - 12));
  return Math.min(rect.left + leftInset, rect.right - 12);
}

export function resolveDocumentPositionAtViewportPoint(view: EditorView, clientX: number, clientY: number) {
  const positionAtCoords = view.posAtCoords({ x: clientX, y: clientY }, false);
  if (typeof positionAtCoords === 'number') {
    return positionAtCoords;
  }
  const documentY = clientY - view.documentTop;
  if (!Number.isFinite(documentY)) {
    return null;
  }
  try {
    return view.lineBlockAtHeight(documentY).from;
  } catch {
    return null;
  }
}

export function resolveDocumentPositionAtViewportY(view: EditorView, clientY: number) {
  const contentRect = view.contentDOM.getBoundingClientRect();
  return resolveDocumentPositionAtViewportPoint(view, resolvePreferredViewportX(contentRect), clientY);
}

export function readEditorScrollMetrics(view: EditorView) {
  const contentPaddingBottom = Number.parseFloat(getComputedStyle(view.contentDOM).paddingBottom);
  return {
    clientHeight: view.scrollDOM.clientHeight,
    contentPaddingBottom: Number.isFinite(contentPaddingBottom) ? contentPaddingBottom : 0,
    scrollHeight: view.scrollDOM.scrollHeight,
    scrollTop: view.scrollDOM.scrollTop
  };
}

export function reconfigureDecorationCompartment(args: {
  buildDecorations: () => Extension;
  compartment: Compartment;
  fallbackLabel: string;
  view: EditorView;
}) {
  try {
    args.view.dispatch({
      effects: args.compartment.reconfigure(args.buildDecorations())
    });
  } catch (error) {
    console.error(args.fallbackLabel, error);
    args.view.dispatch({
      effects: createEmptyDecorationsEffect(args.compartment)
    });
  }
}
