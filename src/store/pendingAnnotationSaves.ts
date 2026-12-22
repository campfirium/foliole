/** Annotations whose newest text is not in the workspace yet, by save key. */
const pendingSaves = new Map<string, () => Promise<boolean>>();

export function trackPendingAnnotationSave(key: string, save: () => Promise<boolean>) {
  pendingSaves.set(key, save);
}

export function untrackPendingAnnotationSave(key: string) {
  pendingSaves.delete(key);
}

export function hasPendingAnnotationSaves() {
  return pendingSaves.size > 0;
}

/** Saves every annotation still waiting, now; false when one of them could not be saved. */
export async function savePendingAnnotations() {
  const results = await Promise.all([...pendingSaves.values()].map((save) => save()));
  return results.every(Boolean);
}
