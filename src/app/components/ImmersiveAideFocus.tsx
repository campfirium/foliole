import { useEffect } from 'react';

import { onWindowPriorityEscape } from '../../shared/platform/keyboard';

import { closeImmersiveAide } from './immersiveAidePanel';

const FOCUS_WAIT_MS = 3000;

// An open menu, list or dialog (Aide's model picker and the like) takes Esc first.
function isOverlayOpen() {
  return Boolean(document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]'));
}

// Opening Aide from reading mode puts the caret in its message box so the reader can type at once.
// The composer can appear a moment later while Aide connects, so wait for it briefly.
// While Aide is open, Esc closes it and returns to the text. It runs ahead of the layer that
// only blurs a focused text box, which registers later when the caret enters the message box.
export function ImmersiveAideFocus() {
  useEffect(() => onWindowPriorityEscape(() => {
    if (isOverlayOpen()) return false;
    closeImmersiveAide();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    return true;
  }), []);
  useEffect(() => {
    const root = document.querySelector('[data-immersive-aide="true"]');
    if (!root) return undefined;
    const focusComposer = () => {
      const input = root.querySelector('textarea');
      if (!input) return false;
      input.focus();
      return true;
    };
    if (focusComposer()) return undefined;
    const observer = new MutationObserver(() => {
      if (focusComposer()) observer.disconnect();
    });
    observer.observe(root, { childList: true, subtree: true });
    const timeout = window.setTimeout(() => observer.disconnect(), FOCUS_WAIT_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
    };
  }, []);
  return null;
}
