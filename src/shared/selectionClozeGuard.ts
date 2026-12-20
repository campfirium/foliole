import {
  getLongClozeFrontGuardThreshold,
  getLongClozeFrontGuardMode,
  getLongClozeSelectionGuardMin
} from './config/longClozeFrontGuardSetting';
import type { SelectionAnnotationPayload } from './selectionAnnotationActions';
import { shouldGuardLongSelectionClozeFront } from './selectionAnnotationActions';

export type LongClozeGuardAction = 'cloze' | 'remind';

/** Image and formula answers have no text length of their own, so only the front counts. */
export function shouldRemindLongClozeFront(front: string) {
  return getLongClozeFrontGuardMode() !== 'off' &&
    shouldGuardLongSelectionClozeFront({ clozeContent: front }, getLongClozeFrontGuardThreshold());
}

export function resolveLongClozeGuardAction(payload: Pick<SelectionAnnotationPayload, 'selectionText' | 'clozeContent'>): LongClozeGuardAction {
  const selectionMin = getLongClozeSelectionGuardMin();
  const shouldCheckSelection = selectionMin <= 0 || payload.selectionText.trim().length > selectionMin;
  return shouldCheckSelection && shouldRemindLongClozeFront(payload.clozeContent) ? 'remind' : 'cloze';
}
