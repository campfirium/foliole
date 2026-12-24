import type { MarkdownConfig } from '@lezer/markdown';

const LOWERCASE_F = 102;
const BARE_NODE_LINK = /^foliole:\/\/node\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}(?:\?[A-Za-z0-9_=&%-]+)?/u;
const MAX_LINK_LENGTH = 512;

/** GFM only links bare web addresses, so a pasted Foliole link needs its own rule. */
export const markdownNodeLinkExtension: MarkdownConfig = {
  parseInline: [{
    name: 'FolioleNodeLink',
    before: 'Link',
    parse(cx, next, pos) {
      if (next !== LOWERCASE_F || (pos > cx.offset && /[\w/]/u.test(cx.slice(pos - 1, pos)))) return -1;
      const link = BARE_NODE_LINK.exec(cx.slice(pos, Math.min(cx.end, pos + MAX_LINK_LENGTH)))?.[0];
      return link ? cx.addElement(cx.elt('URL', pos, pos + link.length)) : -1;
    }
  }]
};
