/**
 * Stored text may keep CRLF line endings (Windows imports), while the editor always counts a line break as one
 * character. These convert anchor ranges between the two; `LineFeed` names the editor's side.
 */
export function toLineFeed(value: string) {
  return value.includes('\r') ? value.replace(/\r\n?/g, '\n') : value;
}

function toLineFeedOffset(stored: string, offset: number) {
  let removed = 0;
  for (let at = stored.indexOf('\r\n'); at >= 0 && at < offset; at = stored.indexOf('\r\n', at + 2)) removed += 1;
  return offset - removed;
}

export function toStoredOffset(stored: string, lineFeedOffset: number) {
  let added = 0;
  for (let at = stored.indexOf('\r\n'); at >= 0 && at - added < lineFeedOffset; at = stored.indexOf('\r\n', at + 2)) added += 1;
  return lineFeedOffset + added;
}

/**
 * The editor range a locator selects in `content`, whether the locator counted CRLF or LF line breaks; null when
 * neither reading selects its text. Without a CR in `content`, a CRLF locator is read as if every break were CRLF.
 */
export function toLineFeedLocator<T extends { from: number; originalText: string; to: number }>(
  content: string,
  locator: T
): T | null {
  const lineFeed = toLineFeed(content);
  const originalText = toLineFeed(locator.originalText);
  const stored = content.includes('\r') ? content : content.replaceAll('\n', '\r\n');
  const fromStored = () => toLineFeed(stored.slice(locator.from, locator.to)) === originalText
    ? { ...locator, from: toLineFeedOffset(stored, locator.from), originalText, to: toLineFeedOffset(stored, locator.to) }
    : null;
  const fromLineFeed = () => lineFeed.slice(locator.from, locator.to) === originalText
    ? { ...locator, originalText }
    : null;
  return content.includes('\r') ? fromStored() ?? fromLineFeed() : fromLineFeed() ?? fromStored();
}
