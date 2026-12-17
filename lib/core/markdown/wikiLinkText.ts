const WIKI_LINK_INNER = /(?<!!)\[\[([^\]\n]+)\]\]/g;
const NODE_ID_TARGET = /^node-id:([a-z0-9:-]+)$/iu;

/** Splits the inside of `[[target|alias]]` at the first `|`, the same place the editor does. */
export function splitWikiLinkInner(inner: string) {
  const separator = inner.indexOf('|');
  const target = (separator < 0 ? inner : inner.slice(0, separator)).trim();
  const alias = separator < 0 ? '' : inner.slice(separator + 1).trim();
  return { target, label: alias || target };
}

/** The node ID a link target names, when it is a `node-id:` target. */
export function readWikiLinkTargetNodeId(target: string) {
  return NODE_ID_TARGET.exec(target.trim())?.[1];
}

/** Replaces every `[[target|alias]]` with the words a reader sees: the alias, or the title. */
export function replaceWikiLinksWithDisplayText(text: string) {
  if (!text.includes('[[')) return text;
  return text.replace(WIKI_LINK_INNER, (whole, inner: string) => splitWikiLinkInner(inner).label || whole);
}

/** Whether a link points at the topic: by `node-id:` (whatever it is called now) or by the topic's title. */
export function wikiLinkPointsAtTopic(inner: string, topicId: string, normalizedTopicTitle: string) {
  const { target } = splitWikiLinkInner(inner);
  if (!target) return false;
  const linkedId = readWikiLinkTargetNodeId(target);
  if (linkedId) return linkedId === topicId;
  return normalizedTopicTitle !== '' && target.toLocaleLowerCase() === normalizedTopicTitle;
}
