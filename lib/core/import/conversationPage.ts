interface ConversationSite {
  /** What the other side is called above its messages. */
  assistant: string;
  hosts: string[];
  /** Address of a page that holds one conversation. */
  path: RegExp;
  /** Every element that may hold one message; one inside another is not read twice. */
  turns: string;
}

type Role = 'assistant' | 'user';

export interface ConversationPageContent {
  html: string;
  /** True when the page loaded only the later messages of a long conversation, so the text lacks its beginning. */
  startsLate?: true;
  /** Empty when the page names the conversation nowhere. */
  title: string;
}

const SITES: ConversationSite[] = [
  {
    assistant: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'], path: /\/(?:c|share|uc)\/[\w-]+/,
    turns: '[data-transcript-key], [data-testid^="conversation-turn"], [data-message-role], [data-message-author-role]'
  },
  {
    assistant: 'Gemini', hosts: ['gemini.google.com'], path: /\/(?:app|share|gem\/[\w-]+)\/[\w-]+/,
    turns: 'user-query, model-response, deep-research-immersive-panel message-content'
  }
];

/** Labels for screen readers, toolbars and progress lines around the words of a message. */
const DECORATIONS = [
  '.sr-only', '.cdk-visually-hidden', '[class*="screen-reader"]', '[data-conversation-role]', '[data-message-attribution]',
  '[data-markdown-copy="exclude"]', '[data-message-actions]', '[data-cot]', 'img[src*="faviconV2"]', 'img[src*="/s2/favicons"]',
  'model-thoughts', 'message-actions', '.code-block-decoration', '.table-footer', '.follow-up-container'
].join(', ');
const CITATIONS = '[data-chatgpt-copy-reference], [data-testid*="citation-pill"]';
/** Gemini hides a question from screen readers, which hear it from a label of its own. */
const SPOKEN_ELSEWHERE = '.query-text [aria-hidden="true"]:not(mat-icon, svg)';
const CODE_BLOCKS = 'pre, .cm-editor, [data-markdown-copy="code-block"]';
const LEAD_TITLE_LENGTH = 60;
const FALLBACK_MIN_LENGTH = 100;

function findSite(url: string) {
  const { hostname } = new URL(url);
  return SITES.find(({ hosts }) => hosts.includes(hostname.replace(/^www\./, ''))) ?? null;
}

function readRole(turn: Element): Role | null {
  const tag = turn.localName.toLowerCase();
  if (tag === 'user-query') return 'user';
  if (tag === 'model-response' || tag === 'message-content') return 'assistant';
  const inner = turn.querySelector('[data-conversation-role], [data-message-author-role]');
  const named = ['data-turn', 'data-message-role', 'data-message-author-role'].map((name) => turn.getAttribute(name)).find(Boolean)
    ?? inner?.getAttribute('data-conversation-role') ?? inner?.getAttribute('data-message-author-role')
    ?? /^(user|assistant)-message-/.exec(turn.getAttribute('data-transcript-key') ?? '')?.[1];
  return named ? named === 'user' ? 'user' : 'assistant' : null;
}

function textNodes(node: Node): Text[] {
  return Array.from(node.childNodes).flatMap((child) => child.nodeType === 3 ? [child as Text] : textNodes(child));
}

/** Code comes inside a viewer with its own toolbar and frames, or in an editor that writes every line as a block. */
function simplifyCode(root: Element) {
  const document = root.ownerDocument;
  for (const block of Array.from(root.querySelectorAll(CODE_BLOCKS))) {
    if (block.parentElement?.closest(CODE_BLOCKS)) continue;
    const source = block.getAttribute('data-markdown-copy-text');
    const codes = Array.from(block.querySelectorAll('code'));
    const lines = Array.from(block.querySelectorAll('.cm-line'));
    if (source === null && codes.length !== 1 && lines.length === 0) continue;
    const code = document.createElement('code');
    // The lines of one `code` may be elements of their own, which the Markdown conversion tells apart.
    // A diagram shows only its drawing, and keeps its source for copying.
    if (source !== null) code.textContent = source.replace(/^```.*\n|\n```\s*$/g, '');
    else if (lines.length > 0) code.textContent = lines.map((line) => line.textContent ?? '').join('\n');
    else code.append(...Array.from(codes[0]!.childNodes));
    const pre = document.createElement('pre');
    pre.append(code);
    block.replaceWith(pre);
  }
}

/** Gemini draws a formula without its source in the markup, and keeps the TeX in an attribute. */
function restoreFormulas(root: Element) {
  for (const formula of Array.from(root.querySelectorAll('[data-math]'))) {
    const math = root.ownerDocument.createElement('math');
    math.setAttribute('alttext', formula.getAttribute('data-math')!);
    if (/\bmath-block\b/.test(formula.getAttribute('class') ?? '')) math.setAttribute('display', 'block');
    formula.replaceWith(math);
  }
}

/** Typed text shows its line breaks through a style, which HTML alone would join into one line. */
function keepTypedLines(root: Element) {
  for (const typed of Array.from(root.querySelectorAll('.whitespace-pre-wrap'))) {
    for (const node of textNodes(typed)) {
      if (!node.data.trim() || !node.data.includes('\n') || node.parentElement?.closest('pre, code, math')) continue;
      const pieces = node.data.trim().split(/\r?\n/).flatMap((line, index) => (
        [...(index > 0 ? [root.ownerDocument.createElement('br')] : []), root.ownerDocument.createTextNode(line)]
      ));
      node.replaceWith(...pieces);
    }
  }
}

/** Headings of a message go below the name of who wrote it, in the order of their own levels. */
function lowerHeadings(root: Element) {
  const headings = Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  const levelOf = (heading: Element) => Number(heading.localName.slice(1));
  const shift = 3 - Math.min(3, ...headings.map(levelOf));
  if (shift === 0) return;
  for (const heading of headings) {
    const lowered = root.ownerDocument.createElement(`h${Math.min(6, levelOf(heading) + shift)}`);
    lowered.append(...Array.from(heading.childNodes));
    heading.replaceWith(lowered);
  }
}

/** A copy of the message as an article would write it; the page itself is not changed. */
function cleanCopy(source: Element) {
  const root = source.cloneNode(true) as Element;
  for (const decoration of Array.from(root.querySelectorAll(DECORATIONS))) decoration.remove();
  for (const words of Array.from(root.querySelectorAll(SPOKEN_ELSEWHERE))) words.removeAttribute('aria-hidden');
  // Pictures open larger and sources open through a button, and buttons are never imported.
  for (const button of Array.from(root.querySelectorAll('button'))) {
    if (button.querySelector('img, a[href]')) button.replaceWith(...Array.from(button.childNodes));
  }
  for (const citation of Array.from(root.querySelectorAll(CITATIONS))) {
    // How many more sources stand behind this one, which the copy cannot open.
    Array.from(citation.querySelectorAll('span')).filter((span) => /^\+\d+$/.test(span.textContent?.trim() ?? '')).forEach((span) => span.remove());
    if (!/\s$/.test(citation.previousSibling?.textContent ?? '')) citation.before(' ');
  }
  for (const image of Array.from(root.querySelectorAll('img[alt^="http"]'))) image.setAttribute('alt', '');
  simplifyCode(root);
  restoreFormulas(root);
  keepTypedLines(root);
  return root;
}

function shortText(value: string | null | undefined, length = Infinity) {
  const characters = Array.from((value ?? '').replace(/\u200e/g, '').replace(/\s+/g, ' ').trim());
  return characters.length > length ? `${characters.slice(0, length).join('')}…` : characters.join('');
}

function readTitle(document: Document, site: ConversationSite, firstQuestion: string) {
  const name = `(?:Google )?${site.assistant}`;
  const title = shortText(document.title).replace(new RegExp(`^${name}\\s*[-–|]\\s*|\\s*[-–|]\\s*${name}$`, 'gi'), '');
  // The product's own name or slogan says nothing about this conversation.
  if (title && !new RegExp(`^${name}(?::|$)|^direct access to Google AI$`, 'i').test(title)) return title;
  return shortText(document.querySelector('.conversation-title')?.textContent) || shortText(firstQuestion, LEAD_TITLE_LENGTH);
}

/** A long conversation loads only its later messages. ChatGPT numbers them, and nobody but the user begins one. */
function startsLate(turn: Element, role: Role) {
  const number = Number(/^conversation-turn-(\d+)$/.exec(turn.getAttribute('data-testid') ?? '')?.[1] ?? 1);
  // A hidden first turn can leave the first question at two.
  return role === 'assistant' || number > 2;
}

const hasContent = (element: Element) => Boolean(element.textContent?.trim()) || element.querySelector('img') !== null;

/**
 * The messages of an AI conversation, in the order of the page, each under the name of who wrote it. Readability
 * would pick the longest one alone. A conversation whose messages are not marked in a known way is kept as one text.
 * Null for any other page.
 */
export function readConversationPage(document: Document, url: string): ConversationPageContent | null {
  const site = findSite(url);
  if (!site) return null;
  const found = Array.from(document.querySelectorAll(site.turns));
  const turns = found.filter((turn) => !turn.parentElement?.closest(site.turns)).flatMap((turn) => {
    const role = readRole(turn);
    const copy = cleanCopy(turn);
    // Without a writer it is a progress line, unless it shows a picture made for the user.
    return hasContent(copy) && (role || copy.querySelector('img')) ? [{ copy, role: role ?? 'assistant' as const, turn }] : [];
  });
  if (turns.length > 0) {
    const html = turns.map(({ copy, role }, index) => {
      lowerHeadings(copy);
      const name = role === 'user' ? 'You' : site.assistant;
      return `${turns[index - 1]?.role === role ? '' : `<h2>${name}</h2>`}<div>${copy.innerHTML}</div>`;
    }).join('\n');
    const late = startsLate(turns[0]!.turn, turns[0]!.role);
    return { html: (late ? '<p>……</p>\n' : '') + html, ...(late ? { startsLate: true as const } : {}), title: readTitle(document, site, turns.find(({ role }) => role === 'user')?.copy.textContent ?? '') };
  }
  const main = site.path.test(new URL(url).pathname) ? document.querySelector('main') : null;
  if (!main) return null;
  const copy = cleanCopy(main);
  for (const part of Array.from(copy.querySelectorAll('aside, footer, header, nav'))) part.remove();
  const text = shortText(copy.textContent);
  return text.length < FALLBACK_MIN_LENGTH ? null : { html: copy.innerHTML, title: readTitle(document, site, '') };
}
