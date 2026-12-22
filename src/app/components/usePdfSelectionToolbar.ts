import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';

import { hasUnsavedAnnotationNote } from '../hooks/unsavedAnnotationNote';

import { resolvePdfSelectionForEvent, type PdfSelectionSnapshot } from './pdfSelectionRuntime';
import { resolvePdfSelectionToolbarPosition } from './pdfSelectionToolbarPosition';

type PdfSelectionInteraction = { kind: 'idle' } | { kind: 'dragging' } | { kind: 'completed'; event: MouseEvent };
interface PdfSelectionToolbarInput {
  onClose: () => void;
  onOpen: (snapshot: PdfSelectionSnapshot, position: { left: number; top: number }) => void;
  surfaceRef: MutableRefObject<HTMLElement | null>;
}

function createToolbarHandlers(input: MutableRefObject<PdfSelectionToolbarInput>, surface: HTMLElement, interaction: MutableRefObject<PdfSelectionInteraction>) {
  const open = (event: MouseEvent | KeyboardEvent, selectionEvent: Event = event) => {
    if (hasUnsavedAnnotationNote()) return;
    const snapshot = resolvePdfSelectionForEvent(surface, selectionEvent);
    if (snapshot) input.current.onOpen(snapshot, resolvePdfSelectionToolbarPosition(event));
  };
  const blur = () => { interaction.current = { kind: 'idle' }; };
  return {
    blur,
    down: (event: MouseEvent) => {
      if (event.button !== 0) return;
      blur();
      if (event.target instanceof Element && event.target.closest('[data-annotation-toolbar="true"]')) return;
      if (hasUnsavedAnnotationNote()) return;
      if (event.target instanceof Node && surface.contains(event.target)) interaction.current = { kind: 'dragging' };
      input.current.onClose();
    },
    up: (event: MouseEvent) => {
      if (event.button !== 0) return;
      const eligible = interaction.current.kind === 'dragging' || (event.target instanceof Node && surface.contains(event.target));
      blur();
      if (!eligible) return;
      interaction.current = { kind: 'completed', event };
      open(event);
    },
    selection: (event: Event) => {
      if (interaction.current.kind === 'completed') open(interaction.current.event, event);
    },
    key: (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        blur();
        if (hasUnsavedAnnotationNote()) return;
        window.getSelection()?.removeAllRanges();
        input.current.onClose();
      } else open(event);
    }
  };
}

export function usePdfSelectionToolbar(input: PdfSelectionToolbarInput) {
  const interaction = useRef<PdfSelectionInteraction>({ kind: 'idle' });
  const currentInput = useRef(input);
  currentInput.current = input;
  useEffect(() => {
    const surface = input.surfaceRef.current;
    if (!surface) return undefined;
    const handlers = createToolbarHandlers(currentInput, surface, interaction);
    document.addEventListener('mousedown', handlers.down, true);
    document.addEventListener('mouseup', handlers.up, true);
    document.addEventListener('selectionchange', handlers.selection);
    window.addEventListener('blur', handlers.blur);
    surface.addEventListener('keyup', handlers.key, true);
    return () => {
      document.removeEventListener('mousedown', handlers.down, true);
      document.removeEventListener('mouseup', handlers.up, true);
      document.removeEventListener('selectionchange', handlers.selection);
      window.removeEventListener('blur', handlers.blur);
      surface.removeEventListener('keyup', handlers.key, true);
    };
  }, [input.surfaceRef]);
}
