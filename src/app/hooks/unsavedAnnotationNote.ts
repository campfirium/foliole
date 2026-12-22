const UNSAVED_NOTE_ATTRIBUTE = 'data-unsaved-annotation-note';

export function unsavedAnnotationNoteProps(draft: string, savedNote = '') {
  return draft.trim() && draft !== savedNote ? { [UNSAVED_NOTE_ATTRIBUTE]: 'true' } : {};
}

/** A note with text in it closes only through its own Cancel or Save, never because another place was used. */
export function hasUnsavedAnnotationNote() {
  return document.querySelector(`[${UNSAVED_NOTE_ATTRIBUTE}]`) !== null;
}
