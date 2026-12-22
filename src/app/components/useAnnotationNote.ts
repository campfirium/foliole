import { useEffect, useMemo, useState } from 'react';

import { createAnnotationAutosave, type CreateAnnotation } from '../../store/annotationAutosave';

/** The note of one selection or highlight: saved while it is typed, and finished on its own once its panel is gone. */
export function useAnnotationNote(args: {
  initialOpen: boolean;
  nodeId?: string | null | undefined;
  onCreateNote: CreateAnnotation;
  parentNodeId?: string | null | undefined;
  savedNote?: string | null | undefined;
  /** What the note is about; another subject starts another note. */
  subject: object | null | undefined;
}) {
  const { initialOpen, nodeId = null, parentNodeId = null, subject } = args;
  const savedNote = args.savedNote ?? '';
  const [draft, setDraft] = useState(savedNote);
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [started, setStarted] = useState(false);
  const autosave = useMemo(
    () => createAnnotationAutosave({ nodeId, note: savedNote, parentNodeId }),
    [nodeId, parentNodeId, savedNote, subject]
  );
  useEffect(() => {
    setDraft(savedNote);
    setIsOpen(initialOpen);
    setStarted(false);
    return () => { void autosave.flush(); };
  }, [autosave, initialOpen, savedNote]);
  return {
    change: (value: string) => {
      setDraft(value);
      if (value.trim()) setStarted(true);
      autosave.change(value, args.onCreateNote);
    },
    close: () => {
      setIsOpen(false);
      void autosave.flush();
    },
    draft,
    flush: autosave.flush,
    isOpen,
    open: () => setIsOpen(true),
    /** Something was written since this note was opened. */
    started
  };
}
