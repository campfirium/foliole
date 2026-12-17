import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';

type HtmlNode = DefaultTreeAdapterTypes.Node;

const WEB_PROTOCOLS = new Set(['http:', 'https:']);

/** The text is exactly one http(s) address: no other words, no second line. */
export function parseSingleWebLink(text: string | null | undefined) {
  const trimmed = (text ?? '').trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (!WEB_PROTOCOLS.has(url.protocol) || !url.hostname || url.username || url.password) return null;
  return url.toString();
}

function collect(node: HtmlNode, found: { anchors: string[]; media: number; text: string[] }) {
  if (node.nodeName === '#text') found.text.push((node as DefaultTreeAdapterTypes.TextNode).value);
  if ('tagName' in node) {
    if (node.tagName === 'a') found.anchors.push(node.attrs.find((attr) => attr.name === 'href')?.value ?? '');
    if (['img', 'picture', 'video', 'audio', 'iframe', 'object', 'svg', 'table'].includes(node.tagName)) found.media += 1;
  }
  if ('childNodes' in node) for (const child of node.childNodes) collect(child, found);
}

/**
 * A copied link often arrives twice: as plain text and as HTML holding one `<a>`. Either way it counts
 * as a single link only when nothing else came with it.
 */
export function readSingleWebLink(input: { html?: string | null; plainText?: string | null }) {
  const url = parseSingleWebLink(input.plainText);
  if (!url) return null;
  const html = (input.html ?? '').trim();
  if (!html) return url;
  const found = { anchors: [] as string[], media: 0, text: [] as string[] };
  collect(parseFragment(html), found);
  if (found.media > 0 || found.anchors.length > 1) return null;
  if (found.anchors.length === 1 && parseSingleWebLink(found.anchors[0]) !== url) return null;
  const text = found.text.join('').trim();
  if (text && parseSingleWebLink(text) !== url && found.anchors.length === 0) return null;
  return url;
}
