import { isClozeMaskChangeOnly, notifyClozeRevealChanged } from '../../editor/model/clozeRevealChange';

import type { FormulaClozePresentationRegion } from './formulaCloze';

export interface FormulaClozeEditorPresentation {
  canCreate: boolean;
  hiddenRegionIds: string[];
  /** Standalone cards render the formula at a different offset than in the source topic. */
  matchByFormulaText?: boolean;
  outlinedRegionIds: string[];
  /** Set on an answer whose formula opens on the question instead, so the answer leaves its own copy out. */
  omitsRepeatedFormula?: boolean;
  /** Set when the card repeats the asked formula, so only the asked copy is masked. */
  targetOccurrenceKey?: string | null;
  regions: FormulaClozePresentationRegion[];
}

const presentationByEditorNodeId = new Map<string, FormulaClozeEditorPresentation>();
export const FORMULA_CLOZE_PRESENTATION_CHANGE_EVENT = 'foliole:formula-cloze-presentation-change';

function notifyFormulaClozePresentationChanged(editorNodeId: string) {
  window.dispatchEvent(
    new CustomEvent<{ editorNodeId: string }>(FORMULA_CLOZE_PRESENTATION_CHANGE_EVENT, {
      detail: { editorNodeId }
    })
  );
}

// Each notification rebuilds every formula widget and cancels an in-progress region drag, so an
// identical re-registration stays silent.
export function registerFormulaClozeEditorPresentation(editorNodeId: string, presentation: FormulaClozeEditorPresentation) {
  const previous = presentationByEditorNodeId.get(editorNodeId);
  presentationByEditorNodeId.set(editorNodeId, presentation);
  if (previous && JSON.stringify(previous) === JSON.stringify(presentation)) return;
  if (previous && presentation.matchByFormulaText && isClozeMaskChangeOnly(previous, presentation)) {
    notifyClozeRevealChanged(editorNodeId);
    return;
  }
  notifyFormulaClozePresentationChanged(editorNodeId);
}

export function unregisterFormulaClozeEditorPresentation(editorNodeId: string) {
  presentationByEditorNodeId.delete(editorNodeId);
  notifyFormulaClozePresentationChanged(editorNodeId);
}

export function getFormulaClozeEditorPresentation(editorNodeId: string | null | undefined) {
  if (!editorNodeId) {
    return null;
  }
  return presentationByEditorNodeId.get(editorNodeId) ?? null;
}

export function getFormulaClozeAnswerEditorNodeId(editorNodeId: string | null) {
  return editorNodeId ? `${editorNodeId}::answer` : null;
}
