import { isolateHistory } from '@codemirror/commands';
import type { ChangeSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

import { STRUCTURE_EDIT_EVENT } from '../model/structureEditKeptText';

export interface EditorStructureEdit {
  changes: readonly { from: number; to?: number; insert?: string }[];
  /** The whole text this edit must produce; anything else writes nothing. */
  content: string;
  selection?: number;
}

/** Applies one structure edit as a single undo step, or leaves the document alone when a guard would alter it. */
export function applyCodeMirrorStructureEdit(view: EditorView, edit: EditorStructureEdit): boolean {
  if (view.state.readOnly || view.composing) return false;
  const transaction = view.state.update({
    annotations: isolateHistory.of('full'),
    changes: edit.changes as ChangeSpec,
    ...(edit.selection === undefined ? {} : { selection: { anchor: edit.selection } }),
    userEvent: STRUCTURE_EDIT_EVENT
  });
  if (!transaction.docChanged || transaction.newDoc.toString() !== edit.content) return false;
  view.dispatch(transaction);
  return true;
}
