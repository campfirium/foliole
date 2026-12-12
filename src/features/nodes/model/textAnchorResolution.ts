import { toLineFeed, toLineFeedLocator } from '../../../../lib/core/anchors/anchorLineEndings';

import {
  getTextAnchorLocators,
  type NodeAnchorLink,
  type TextAnchorLocator
} from './nodeTypes';

/** Returns the range in editor offsets, where a line break counts as one character. */
export function resolveTextAnchorLocatorInContent(
  parentContent: string,
  locator: TextAnchorLocator
): TextAnchorLocator | null {
  if (!parentContent.includes('\r') && parentContent.slice(locator.from, locator.to) === locator.originalText) {
    return locator;
  }
  if (locator.originalText.length === 0) {
    return null;
  }
  const exact = toLineFeedLocator(parentContent, locator);
  if (exact) {
    return exact;
  }
  const content = toLineFeed(parentContent);
  const originalText = toLineFeed(locator.originalText);
  const firstIndex = content.indexOf(originalText);
  if (firstIndex < 0 || content.indexOf(originalText, firstIndex + 1) >= 0) {
    return null;
  }
  return {
    from: firstIndex,
    originalText,
    to: firstIndex + originalText.length
  };
}

export function resolveTextAnchorLocatorsInContent(parentContent: string, locator: unknown) {
  const locators = getTextAnchorLocators(locator);
  const resolved = locators
    .map(range => resolveTextAnchorLocatorInContent(parentContent, range))
    .filter((range): range is TextAnchorLocator => range !== null);
  return resolved.length === locators.length ? resolved : null;
}

export function resolveTextAnchorLinkInContent(
  anchorLink: NodeAnchorLink,
  parentContent: string
): NodeAnchorLink | null {
  const resolvedLocators = resolveTextAnchorLocatorsInContent(parentContent, anchorLink.locator);
  if (!resolvedLocators) return null;
  if (resolvedLocators.length === 0) return anchorLink;
  return {
    ...anchorLink,
    locator: resolvedLocators.length === 1
      ? resolvedLocators[0]!
      : { ranges: resolvedLocators }
  };
}
