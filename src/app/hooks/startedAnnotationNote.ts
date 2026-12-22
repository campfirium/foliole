const STARTED_NOTE_ATTRIBUTE = 'data-started-annotation-note';

export function startedAnnotationNoteProps(started: boolean) {
  return started ? { [STARTED_NOTE_ATTRIBUTE]: 'true' } : {};
}

/** A new note being written already made its highlight, so a highlight command only has to close it. */
export function hasStartedAnnotationNote() {
  return document.querySelector(`[${STARTED_NOTE_ATTRIBUTE}]`) !== null;
}
