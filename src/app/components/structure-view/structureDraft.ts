let pending: (() => void) | null = null;

/** An open title or card editor holds text the document does not have yet; registering lets every save collect it first. */
export function registerStructureDraft(commit: () => void) {
  pending = commit;
  return () => { if (pending === commit) pending = null; };
}

export function commitStructureDraft() {
  const commit = pending;
  pending = null;
  commit?.();
}
