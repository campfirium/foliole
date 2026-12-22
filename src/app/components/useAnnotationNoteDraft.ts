import { useCallback, useEffect, useState } from 'react';

import {
  forgetAnnotationNoteDraft,
  readAnnotationNoteDraft,
  rememberAnnotationNoteDraft,
  type AnnotationNoteSubject
} from '../hooks/annotationNoteDrafts';

import { useAnnotationNoteSave } from './useAnnotationNoteSave';

export function useAnnotationNoteDraft(args: {
  initialOpen: boolean;
  onClose: () => void;
  onCreateNote: (note: string) => boolean | Promise<boolean> | void;
  savedNote?: string | null | undefined;
  subject: AnnotationNoteSubject;
}) {
  const { initialOpen, subject } = args;
  const savedNote = args.savedNote ?? '';
  const [draft, setDraft] = useState(() => readAnnotationNoteDraft(subject) ?? savedNote);
  const [isOpen, setIsOpen] = useState(initialOpen || readAnnotationNoteDraft(subject) !== null);
  const forget = useCallback(() => forgetAnnotationNoteDraft(subject), [subject]);
  const { clearError, error, save, saving } = useAnnotationNoteSave({
    draft,
    onClose: () => { forget(); args.onClose(); },
    onCreateNote: args.onCreateNote
  });
  useEffect(() => {
    const kept = readAnnotationNoteDraft(subject);
    setDraft(kept ?? savedNote);
    setIsOpen(initialOpen || kept !== null);
    clearError();
  }, [clearError, initialOpen, savedNote, subject]);
  return {
    cancel: () => { forget(); setIsOpen(false); clearError(); },
    change: (value: string) => {
      setDraft(value);
      rememberAnnotationNoteDraft(subject, value, savedNote);
      clearError();
    },
    draft,
    error,
    forget,
    isOpen,
    open: () => setIsOpen(true),
    save,
    saving
  };
}
