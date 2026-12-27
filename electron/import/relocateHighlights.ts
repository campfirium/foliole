import { resolveBestOriginalTextCandidate } from '../../lib/core/anchors/textAnchorTextSearch.js';
import { parseStoredAnchorLink } from '../../lib/core/database/anchorLinkCodec.js';
import { parseStoredImageRegions } from '../../lib/core/database/imageRegionCodec.js';
import type { UpdateNodeAnchorLinkInput } from '../../lib/core/database/nodeMutations.js';
import { remapStoredTextAnchorLink } from '../../lib/core/database/storedAnchorLinkRemap.js';
import { openDatabaseConnection } from '../database/connection.js';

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
        isLost ||= !found;
        return found ?? locator;
      }
    });
    if (!relocated) return [];
    return [{
      anchorLink: (isLost ? { id: anchorLink.id, kind: anchorLink.kind } : relocated.anchorLink) as UpdateNodeAnchorLinkInput['anchorLink'],
      imageRegions: isLost ? null : relocated.imageRegions, nodeId: row.id, updatedAt: input.updatedAt
    }];
  });
}
