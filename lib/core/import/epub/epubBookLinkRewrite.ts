import { createEpubBookLinkLookup, type EpubBookLinkIndex } from './epubBookLinkIndex.js';

interface MarkdownLink {
  end: number;
  label: string;
  start: number;
  target: string;
}

const FENCE = /^\s{0,3}(```|~~~)/u;
const SCHEME = /^[a-z][a-z0-9+.-]*:/iu;

function isEscaped(text: string, index: number) {
  let slashes = 0;
  for (let at = index - 1; at >= 0 && text[at] === '\\'; at -= 1) slashes += 1;
  return slashes % 2 === 1;
}

function findLabelEnd(text: string, from: number) {
  let depth = 0;
  for (let at = from; at < text.length; at += 1) {
    const character = text[at];
    if (character === '\n' || isEscaped(text, at)) continue;
    if (character === '[') depth += 1;
    if (character === ']') {
      if (depth === 0) return at;
      depth -= 1;
    }
  }
  return -1;
}

function findTargetEnd(text: string, from: number) {
  let depth = 0;
  for (let at = from; at < text.length; at += 1) {
    const character = text[at];
    if (character === '\n') return -1;
    if (isEscaped(text, at)) continue;
    if (character === '(') depth += 1;
    if (character === ')') {
      if (depth === 0) return at;
      depth -= 1;
    }
  }
  return -1;
}

/** Inline `[label](target)` links of one line, images excluded; a link whose label holds an image is still found. */
function collectLineLinks(line: string) {
  const links: MarkdownLink[] = [];
  for (let at = 0; at < line.length; at += 1) {
    if (line[at] !== '[' || isEscaped(line, at) || line[at - 1] === '!' || line[at - 1] === '^') continue;
    const labelEnd = findLabelEnd(line, at + 1);
    if (labelEnd < 0 || line[labelEnd + 1] !== '(') continue;
    const targetEnd = findTargetEnd(line, labelEnd + 2);
    if (targetEnd < 0) continue;
    links.push({ end: targetEnd + 1, label: line.slice(at + 1, labelEnd), start: at, target: line.slice(labelEnd + 2, targetEnd).trim() });
    at = targetEnd;
  }
  return links;
}

/** An internal link label cannot hold `[`, `]`, `|`, escapes, line breaks or inline marks, so those become spaces. */
function cleanWikiLabel(label: string) {
  return label.replace(/[[\]|\\\r\n*`]+/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function isBookRelative(target: string) {
  const href = target.startsWith('<') && target.endsWith('>') ? target.slice(1, -1) : target;
  return Boolean(href) && !href.startsWith('#') && !href.startsWith('/') && !SCHEME.test(href) ? href : null;
}

export interface EpubBookLinkRewriteInput {
  index: EpubBookLinkIndex | undefined;
  /** Topic keys before the split choice folded some of them into their ancestors. */
  rawNodes: ReadonlyArray<{ key: string; parentKey: string | null }>;
  /** Topic keys that are actually written. */
  placedKeys: Iterable<string>;
  /** Node id of a written topic; without it every link inside the book becomes plain text. */
  idForKey?: (key: string) => string;
}

export type EpubBookLinkRewriter = (content: string, ownKey: string | null) => string;

/**
 * Turns links between pages of the same book into links to the imported topics. A link whose page did not become
 * a topic, or that would open the topic it sits in, keeps its text and loses the dead target.
 */
export function createEpubBookLinkRewriter(input: EpubBookLinkRewriteInput): EpubBookLinkRewriter {
  const lookup = createEpubBookLinkLookup(input.index ?? { fragments: [], pages: [], sources: [] });
  const parents = new Map(input.rawNodes.map((node) => [node.key, node.parentKey]));
  const placed = new Set(input.placedKeys);
  const placedAncestor = (key: string | null) => {
    const seen = new Set<string>();
    for (let current = key; current && !seen.has(current); current = parents.get(current) ?? null) {
      if (placed.has(current)) return current;
      seen.add(current);
    }
    return null;
  };
  const rewriteLink = (link: MarkdownLink, ownKey: string | null) => {
    const href = isBookRelative(link.target);
    if (!href) return null;
    const targetKey = placedAncestor(lookup.resolve(href, ownKey));
    const label = cleanWikiLabel(link.label);
    if (!targetKey || targetKey === ownKey || !input.idForKey || !label || link.label.includes('![')) return link.label;
    return `[[node-id:${input.idForKey(targetKey)}|${label}]]`;
  };
  return (content, ownKey) => {
    if (!content.includes('](')) return content;
    let fence: string | null = null;
    return content.split('\n').map((line) => {
      const marker = FENCE.exec(line)?.[1];
      if (marker) fence = fence === marker ? null : (fence ?? marker);
      if (fence || marker) return line;
      let next = line;
      for (const link of collectLineLinks(line).reverse()) {
        const replacement = rewriteLink(link, ownKey);
        if (replacement !== null) next = next.slice(0, link.start) + replacement + next.slice(link.end);
      }
      return next;
    }).join('\n');
  };
}

/** Rewriters for one book as written: without ids for the book topic, whose id the host assigns; with them for chapters. */
export function epubBookLinkRewriters(
  book: { links?: EpubBookLinkIndex | undefined; nodes: EpubBookLinkRewriteInput['rawNodes'] },
  placed: ReadonlyArray<{ key: string }>
) {
  const base = { index: book.links, placedKeys: placed.map((node) => node.key), rawNodes: book.nodes };
  return {
    forBookTopic: createEpubBookLinkRewriter(base),
    forChapters: (idForKey: (key: string) => string) => createEpubBookLinkRewriter({ ...base, idForKey })
  };
}
