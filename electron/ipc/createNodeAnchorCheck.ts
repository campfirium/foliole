import { toLineFeed, toStoredOffset } from '../../lib/core/anchors/anchorLineEndings.js';
import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { loadNodeBodyResolution } from '../../lib/core/database/nodeBodyResolution.js';
import type { NodeAnchorLinkPayload } from '../../lib/core/database/nodeMutationPayloads.js';

type TextLocator = { from: number; originalText: string; to: number };

function isTextLocator(locator: unknown): locator is TextLocator {
  const value = locator as Partial<TextLocator> | undefined;
  return !!value && typeof value.from === 'number' && typeof value.to === 'number'
    && typeof value.originalText === 'string' && value.originalText.length > 0
    && !('x' in (value as object));
}

/** The occurrence of `text` whose start is closest to `preferred`, or null when the text is gone. */
function nearestOccurrence(content: string, text: string, preferred: number) {
  let best: number | null = null;
  for (let at = content.indexOf(text); at >= 0; at = content.indexOf(text, at + 1)) {
    if (best === null || Math.abs(at - preferred) < Math.abs(best - preferred)) best = at;
  }
  return best;
}

/** The renderer counts a CRLF break as one character; store the range in the parent's own offsets. */
function locatorInStoredOffsets(content: string, locator: TextLocator): TextLocator | null {
  if (!content.includes('\r\n')) return null;
  const text = toLineFeed(locator.originalText);
  if (toLineFeed(content).slice(locator.from, locator.to) !== text) return null;
  const from = toStoredOffset(content, locator.from);
  const to = toStoredOffset(content, locator.to);
  return { from, originalText: content.slice(from, to), to };
}

/**
 * A new text anchor's offsets were computed by the renderer against the parent text it had at the time. A background
 * rewrite of that text (remote images becoming local ones) can land before the command arrives, so the offsets are
 * checked against the stored text here: kept when they still select `originalText`, moved to the nearest copy of it
 * otherwise, and refused when the text is gone.
 */
export function alignCreatedTextAnchor(driver: DatabaseDriver, parentNodeId: string | null,
  anchorLink: NodeAnchorLinkPayload | null): NodeAnchorLinkPayload | null {
  if (!parentNodeId || !anchorLink || anchorLink.kind === 'image-excerpt' || !isTextLocator(anchorLink.locator)) return anchorLink;
  const body = loadNodeBodyResolution(driver, parentNodeId);
  if (!body || body.status !== 'resolved') return anchorLink;
  const locator = anchorLink.locator;
  const stored = locatorInStoredOffsets(body.content, locator);
  if (stored) return { ...anchorLink, locator: stored };
  if (body.content.slice(locator.from, locator.to) === locator.originalText) return anchorLink;
  const from = nearestOccurrence(body.content, locator.originalText, locator.from);
  if (from === null) throw new Error('anchor_text_not_found');
  return { ...anchorLink, locator: { from, originalText: locator.originalText, to: from + locator.originalText.length } };
}
