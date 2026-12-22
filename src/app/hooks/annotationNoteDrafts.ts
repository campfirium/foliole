/** Text typed for a selection or a highlight, kept until it is saved or cancelled even while its panel is not on screen. */
const draftsBySubject = new WeakMap<object, string>();

export type AnnotationNoteSubject = object | null | undefined;

export function readAnnotationNoteDraft(subject: AnnotationNoteSubject) {
  return subject ? draftsBySubject.get(subject) ?? null : null;
}

export function rememberAnnotationNoteDraft(subject: AnnotationNoteSubject, draft: string, savedNote = '') {
  if (!subject) return;
  if (draft.trim() && draft !== savedNote) draftsBySubject.set(subject, draft);
  else draftsBySubject.delete(subject);
}

export function forgetAnnotationNoteDraft(subject: AnnotationNoteSubject) {
  if (subject) draftsBySubject.delete(subject);
}
