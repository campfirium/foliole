import type { SyncNodeRecordMetadata } from './syncNodeRecordSource.js';

export interface TopicMergedValue {
  value: string;
  source: SyncNodeRecordMetadata;
  /** Sides that changed the `[title, is_title_manual]` group to a typed title. */
  typed?: readonly SyncNodeRecordMetadata[];
}

function isTypedChange(base: string, value: string) {
  return value !== base && (JSON.parse(value) as unknown[])[1] === true;
}

/** Collects the typed renames; without a readable base nothing counts as changed. */
export function collectTypedTitles(base: string | undefined, current: TopicMergedValue,
  incomingValue: string, incoming: SyncNodeRecordMetadata): TopicMergedValue {
  if (base === undefined) return current;
  const typed = new Set(current.typed);
  // `source` and `value` of this group stay those of the local side.
  if (isTypedChange(base, current.value)) typed.add(current.source);
  if (isTypedChange(base, incomingValue)) typed.add(incoming);
  return { ...current, typed: [...typed] };
}

/**
 * `target` starts with the winning body's title. It takes a typed title only when the renames agree on one; otherwise
 * the title keeps following the body.
 */
export function applyTypedTitle(target: Record<string, unknown>, { typed = [] }: TopicMergedValue) {
  if (new Set(typed.map(side => side.snapshot.title)).size !== 1) return;
  target.title = typed[0]!.snapshot.title;
  target.is_title_manual = true;
}
