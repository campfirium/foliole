import { resolveBestOriginalTextCandidate } from '../../lib/core/anchors/textAnchorTextSearch.js';
import { parseStoredAnchorLink } from '../../lib/core/database/anchorLinkCodec.js';
import { parseStoredImageRegions } from '../../lib/core/database/imageRegionCodec.js';
import type { UpdateNodeAnchorLinkInput } from '../../lib/core/database/nodeMutations.js';
import { remapStoredTextAnchorLink } from '../../lib/core/database/storedAnchorLinkRemap.js';
import { openDatabaseConnection } from '../database/connection.js';

const DISTINCTIVE_LENGTH = 24;
const MIN_SHARED_CONTEXT = 8;
const CONTEXT_WINDOW = 120;

function sharedLength(left: string, right: string, fromEnd: boolean) {
  const max = Math.min(left.length, right.length);
  let length = 0;
  while (length < max && (fromEnd
    ? left[left.length - 1 - length] === right[right.length - 1 - length]
    : left[length] === right[length])) length += 1;
  return length;
}

/** A short passage that turns up again is the same one only if the text around it came along. */
function keepsSurroundings(found: { from: number; to: number }, locator: { from: number; to: number }, previous: string, next: string) {
  if (found.to - found.from >= DISTINCTIVE_LENGTH) return true;
  const before = sharedLength(previous.slice(Math.max(0, locator.from - CONTEXT_WINDOW), locator.from),
    next.slice(Math.max(0, found.from - CONTEXT_WINDOW), found.from), true);
  const after = sharedLength(previous.slice(locator.to, locator.to + CONTEXT_WINDOW), next.slice(found.to, found.to + CONTEXT_WINDOW), false);
  return before >= MIN_SHARED_CONTEXT || after >= MIN_SHARED_CONTEXT;
}

/**
 * Finds the highlights and clozes of a Topic again in a text that replaces its whole body. One edit leaves the text
 * around it in place; a replaced body may differ in many places, so each passage is looked up by its own words.
 * A passage the new text lacks keeps its excerpt, without a place in the text.
 */
export function relocateHighlights(input: { nextContent: string; nodeId: string; previousContent: string; updatedAt: string }) {
  const rows = openDatabaseConnection().driver.queryAll<{ anchor_link: string; id: string; image_regions: string | null }>(
    'SELECT id, anchor_link, image_regions FROM nodes WHERE parent_id = ? AND deleted_at IS NULL AND anchor_link IS NOT NULL',
    [input.nodeId]
  );
  return rows.flatMap((row): UpdateNodeAnchorLinkInput[] => {
    const anchorLink = parseStoredAnchorLink(row.anchor_link);
    if (!anchorLink) return [];
    let isLost = false;
    const relocated = remapStoredTextAnchorLink({
      anchorLink, imageRegions: parseStoredImageRegions(row.image_regions), nextContent: input.nextContent,
      previousContent: input.previousContent,
      remapLocator: (locator) => {
        const found = resolveBestOriginalTextCandidate({
          locator, nextContent: input.nextContent, originalText: locator.originalText,
          preferredIndex: locator.from, previousContent: input.previousContent
        });
        const kept = found && keepsSurroundings(found, locator, input.previousContent, input.nextContent) ? found : null;
        isLost ||= !kept;
        return kept ?? locator;
      }
    });
    if (!relocated) return [];
    return [{
      anchorLink: (isLost ? { id: anchorLink.id, kind: anchorLink.kind } : relocated.anchorLink) as UpdateNodeAnchorLinkInput['anchorLink'],
      imageRegions: isLost ? null : relocated.imageRegions, nodeId: row.id, updatedAt: input.updatedAt
    }];
  });
}
