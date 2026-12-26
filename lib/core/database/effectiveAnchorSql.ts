/**
 * The anchor of a node as readers use it. When its place in the parent text is lost, only the locator is dropped:
 * the node stays an excerpt, without a location.
 */
export function effectiveAnchorLinkSql(prefix: 'n.' | '' = 'n.') {
  return `CASE WHEN ${prefix}anchor_resolution_status LIKE 'unmapped_%'
    THEN CASE WHEN json_valid(${prefix}anchor_link) THEN json_remove(${prefix}anchor_link, '$.locator') END
    ELSE ${prefix}anchor_link END AS anchor_link`;
}
