/**
 * Topic facts that do not follow the body: each group takes the side that changed it. `compared` tells whether a side
 * changed the group; `carried` travels with it from the chosen side.
 */
export const TOPIC_FIELD_GROUPS: ReadonlyArray<{
  compared: readonly string[]; carried?: readonly string[]; typedTitle?: boolean
}> = [
  // An anchor is a place in the parent's text, so its last check against that text stays with it.
  { compared: ['anchor_link', 'image_regions'], carried: ['anchor_resolution_status', 'anchor_source_version_id'] },
  ...['priority', 'enforce_priority', 'reveal', 'shelved_at', 'desired_retention', 'enable_short_term',
    'sequential_reading_enabled', 'hide_title_heading', 'virtual_filter', 'frontmatter'].map(name => ({ compared: [name] })),
  // A derived title follows the winning body, so only a typed one can move across (`topicTitleMerge`).
  { compared: ['title', 'is_title_manual'], typedTitle: true }
];
export const TOPIC_COMPARED_FIELDS = TOPIC_FIELD_GROUPS.flatMap(group => group.compared);

/** Selects the compared fields of a stored version as one JSON array, in `TOPIC_COMPARED_FIELDS` order. */
export const TOPIC_MERGED_FIELDS_SQL = `json_extract(snapshot_json, ${TOPIC_COMPARED_FIELDS.map(name => `'$.${name}'`).join(', ')})`;
