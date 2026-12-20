/** Masks opened or closed on an unchanged document: editors repaint the masks only, never the image or formula. */
export const CLOZE_REVEAL_CHANGE_EVENT = 'foliole:cloze-reveal-change';

export interface ClozeMaskState {
  hiddenRegionIds: string[];
  outlinedRegionIds: string[];
}

export function notifyClozeRevealChanged(editorNodeId: string) {
  window.dispatchEvent(new CustomEvent<{ editorNodeId: string }>(CLOZE_REVEAL_CHANGE_EVENT, { detail: { editorNodeId } }));
}

export function isClozeMaskChangeOnly<T extends ClozeMaskState>(previous: T, next: T) {
  const withoutMasks = (value: T) => JSON.stringify({ ...value, hiddenRegionIds: [], outlinedRegionIds: [] });
  const masks = (value: T) => JSON.stringify([value.hiddenRegionIds, value.outlinedRegionIds]);
  return masks(previous) !== masks(next) && withoutMasks(previous) === withoutMasks(next);
}

/** A revealed region keeps its outline, so the learner still sees what was asked. */
export function resolveClozeMaskState(regionIds: string[], revealed: boolean): ClozeMaskState {
  return { hiddenRegionIds: revealed ? [] : regionIds, outlinedRegionIds: revealed ? regionIds : [] };
}
