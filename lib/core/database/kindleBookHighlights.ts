import { formatHighlightCardContent, parseExcerptAnnotationContent } from '../annotations/textAnnotationContent.js';
import type { HighlightSourceEntry } from '../import/highlightSourceBooks.js';

import { parseStoredAnchorLink } from './anchorLinkCodec.js';
import type { AnchorSourcePlace } from './anchorLinkImportMarkers.js';
import type { DatabaseDriver } from './driver.js';
import { HIGHLIGHT_FILE_ID_PREFIX, idAttempts, isKindleBookTopicId, readAttempts } from './importHighlightsIdentity.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { readParentChildOrder } from './parentChildOrder.js';

export interface KindleTopicHighlight {
  entry: HighlightSourceEntry;
  nodeId: string;
  /** Still exactly as imported, so a second copy of the same place can go without losing anything. */
  untouched: boolean;
}

interface ExcerptRow {
  [column: string]: unknown;
  anchor_link: string | null;
  has_child: number;
  has_history: number;
  id: string;
  is_title_manual: number;
}

export function toSourcePlace({ location, page }: HighlightSourceEntry): AnchorSourcePlace | null {
  if (location) return { at: location.start, unit: 'location' };
  return page !== null && /^\d+$/u.test(page) ? { at: Number(page), unit: 'page' } : null;
}

/** One number for the order of places; a page cannot be compared with a location and comes after all of them. */
export function sourcePlaceOrder(place: AnchorSourcePlace | null | undefined) {
  return place ? place.at + (place.unit === 'page' ? 1e12 : 0) : null;
}

export function compareSourcePlaces(left: HighlightSourceEntry, right: HighlightSourceEntry) {
  const [first, second] = [sourcePlaceOrder(toSourcePlace(left)), sourcePlaceOrder(toSourcePlace(right))];
  if (first === null || second === null) return Number(first === null) - Number(second === null);
  return first - second;
}

function toEntry(row: ExcerptRow, order: number, content: string): HighlightSourceEntry {
  const anchor = parseStoredAnchorLink(row.anchor_link);
  const place = anchor?.sourcePlace;
  return {
    identity: '', kind: anchor?.sourceText ? 'highlight' : 'note',
    location: place?.unit === 'location' ? { end: place.at, start: place.at } : null,
    note: parseExcerptAnnotationContent({ content }).note, order,
    page: place?.unit === 'page' ? `${place.at}` : null, text: anchor?.sourceText ?? ''
  };
}

/** The topic that holds a book's highlights as long as it is not in Trash. */
export function readKindleBookTopic(driver: DatabaseDriver, topicId: string) {
  return readAttempts(driver, idAttempts(topicId)).find(({ deletedAt }) => deletedAt === null)?.id ?? null;
}

/** The imported highlights directly below a Kindle topic, in order. What the user put there is not among them. */
export function readKindleTopicHighlights(driver: DatabaseDriver, topicId: string): KindleTopicHighlight[] {
  const rows = new Map(driver.queryAll<ExcerptRow>(`SELECT n.id, n.anchor_link, n.is_title_manual,
      EXISTS (SELECT 1 FROM nodes child WHERE child.parent_id = n.id AND child.deleted_at IS NULL) AS has_child,
      EXISTS (SELECT 1 FROM node_reading r WHERE r.node_id = n.id) OR EXISTS (SELECT 1 FROM node_review r WHERE r.node_id = n.id)
        AS has_history
    FROM nodes n WHERE n.parent_id = ? AND n.deleted_at IS NULL AND n.anchor_link IS NOT NULL`, [topicId])
    .filter(({ id }) => id.startsWith(HIGHLIGHT_FILE_ID_PREFIX)).map((row) => [row.id, row]));
  return readParentChildOrder(driver, topicId).childIds.flatMap((nodeId, order) => {
    const row = rows.get(nodeId);
    const content = row ? loadNodeBodyResolution(driver, nodeId)?.content : undefined;
    if (!row || content === undefined) return [];
    const entry = toEntry(row, order, content);
    return [{ entry, nodeId, untouched: !row.has_child && !row.has_history && row.is_title_manual === 0
      && content === formatHighlightCardContent({ text: entry.text }) }];
  });
}

/** Whether there is anything left in the topic to link to the book's text. */
export function canLinkKindleTopic(driver: DatabaseDriver, nodeId: string) {
  if (!isKindleBookTopicId(nodeId)) return false;
  return Boolean(driver.queryOne(`SELECT 1 FROM nodes topic JOIN nodes child ON child.parent_id = topic.id
    WHERE topic.id = ? AND topic.deleted_at IS NULL AND child.deleted_at IS NULL AND child.anchor_link IS NOT NULL
      AND substr(child.id, 1, ?) = ? LIMIT 1`, [nodeId, HIGHLIGHT_FILE_ID_PREFIX.length, HIGHLIGHT_FILE_ID_PREFIX]));
}
