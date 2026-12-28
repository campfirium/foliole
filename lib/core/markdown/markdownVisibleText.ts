import { folioleMarkdownParser } from './folioleMarkdownParser.js';

export interface MarkdownSpan {
  from: number;
  to: number;
}

export interface MarkdownVisibleText {
  /** Links, emphasis, footnotes and the like, which an excerpt must not cut through. */
  constructs: MarkdownSpan[];
  /** The source offsets a reader does not see: syntax, addresses, footnote notes. */
  hidden: Uint8Array;
  tables: MarkdownSpan[];
}

const CONSTRUCTS = new Set([
  'Emphasis', 'Footnote', 'InlineCode', 'InlineMath', 'LenientPunctuationEmphasis', 'LenientStrongEmphasis', 'Link',
  'SourceHighlight', 'Strikethrough', 'StrongEmphasis', 'WikiLink'
]);
const UNSEEN = new Set([
  'CalloutFold', 'CalloutKind', 'Comment', 'CommentBlock', 'Embed', 'FootnoteNote', 'Frontmatter', 'Image',
  'TableDelimiter', 'TaskMarker'
]);
/** Markup only. Anything else in angle brackets, such as a type parameter in prose, is text. */
const TAG = /<\/?(?:a|b|br|div|em|i|kbd|mark|p|span|strong|sub|sup|table|tbody|td|th|thead|tr|u)\b[^<>]*>/gi;

/** Parts of a link that only say where it goes. An address may also be the words of a link. */
function isDestination(markdown: string, name: string, from: number) {
  return name === 'LinkLabel' || name === 'LinkTitle' || (name === 'URL' && /\]\(\s*<?$/.test(markdown.slice(Math.max(0, from - 4), from)));
}

/** Which characters of Markdown a reader of the rendered text sees. */
export function readMarkdownVisibleText(markdown: string): MarkdownVisibleText {
  const hidden = new Uint8Array(markdown.length);
  const constructs: MarkdownSpan[] = [];
  const tables: MarkdownSpan[] = [];
  folioleMarkdownParser.parse(markdown).iterate({
    enter(node) {
      const { from, name, to } = node;
      if (CONSTRUCTS.has(name)) constructs.push({ from, to });
      if (name === 'Table') tables.push({ from, to });
      if (name.endsWith('Mark') || UNSEEN.has(name) || (node.node.parent?.name === 'Link' && isDestination(markdown, name, from))) {
        hidden.fill(1, from, to);
      }
      if (name === 'Escape' || name === 'HardBreak') hidden[from] = 1;
      if (name === 'HTMLBlock' || name === 'HTMLTag') {
        for (const tag of markdown.slice(from, to).matchAll(TAG)) hidden.fill(1, from + tag.index, from + tag.index + tag[0].length);
      }
    }
  });
  return { constructs, hidden, tables };
}
