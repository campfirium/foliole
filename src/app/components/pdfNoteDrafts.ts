import { useEffect, useState } from 'react';

import type { PdfSelectionSnapshot } from './pdfSelectionRuntime';

export type PdfSelectionMenu = Pick<PdfSelectionSnapshot, 'locator' | 'selectionText'> & { left: number; top: number };

/** Notes being written, by PDF document: only the PDF on screen stays mounted, so its note waits here for the return. */
const unfinishedNotes = new Map<string, { draft: string; menu: PdfSelectionMenu }>();

export function readPdfNote(nodeId: string | null) {
  return nodeId === null ? undefined : unfinishedNotes.get(nodeId);
}

export function forgetPdfNote(nodeId: string | null) {
  if (nodeId !== null) unfinishedNotes.delete(nodeId);
}

export function usePdfNoteDraft() {
  const [noteDraft, setDraft] = useState('');
  const [noteOpen, setOpen] = useState(false);
  const [noteFailed, setNoteFailed] = useState(false);
  return {
    noteDraft,
    noteFailed,
    noteOpen,
    setNoteDraft: (value: string) => { setDraft(value); setNoteFailed(false); },
    setNoteFailed,
    setNoteOpen: (open: boolean) => { setOpen(open); setNoteFailed(false); }
  };
}

export function useRememberPdfNote(
  nodeId: string | null,
  menu: PdfSelectionMenu | null,
  note: { noteDraft: string; noteOpen: boolean }
) {
  const { noteDraft, noteOpen } = note;
  useEffect(() => {
    if (nodeId === null || !menu) return;
    if (noteOpen && noteDraft.trim()) unfinishedNotes.set(nodeId, { draft: noteDraft, menu });
    else unfinishedNotes.delete(nodeId);
    // The document is left out of the dependencies: right after a switch the text on screen is still the previous one's.
  }, [menu, noteDraft, noteOpen]);
}
