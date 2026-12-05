import { buildFootnotePresentation } from '../model/footnotePresentation';
import type { MarkdownLinkReferenceMap } from '../model/markdownLinkReferences';
import { segmentMarkdownTableInlineText, type MarkdownTableInlineToken } from '../model/markdownTableInline';
import type { MarkdownTableCellAlignment, MarkdownTableCellPlan } from '../model/markdownTablePlans';

import type { EditorTextAnchorDecoration } from './EditorAdapter';
import { MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE } from './liveMarkdownTableSelection';
import { sliceTextByAnchorClasses } from './textAnchorDecorations';

function appendInlineToken(container: HTMLElement, token: MarkdownTableInlineToken) {
  if (token.kind === 'text') container.append(document.createTextNode(token.text));
  if (token.kind === 'emphasis') appendEmphasisElement(container, token.text);
  if (token.kind === 'strong') appendStrongElement(container, token.text);
  if (token.kind === 'strikethrough') appendStrikethroughElement(container, token.text);
  if (token.kind === 'sourceHighlight') appendSourceHighlightElement(container, token.text);
  if (token.kind === 'inlineCode') appendInlineCodeElement(container, token.text);
  if (token.kind === 'autolink') appendAutolinkElement(container, token.text, token.href);
  if (token.kind === 'footnote') appendFootnoteElement(container, token.label, token.note);
  if (token.kind === 'link') appendAutolinkElement(container, token.text, token.href);
  if (token.kind === 'unsafeLink') appendUnsafeLinkElement(container, token.text);
  if (token.kind === 'embed') appendEmbedElement(container, token.text, token.target);
  if (token.kind === 'wikiLink') appendWikiLinkElement(container, token.text, token.title);
}

function appendEmphasisElement(container: HTMLElement, text: string) {
  const emphasis = document.createElement('span');
  emphasis.className = 'cm-md-emphasis';
  emphasis.textContent = text;
  container.append(emphasis);
}

function appendStrongElement(container: HTMLElement, text: string) {
  const strong = document.createElement('span');
  strong.className = 'cm-md-strong';
  strong.textContent = text;
  container.append(strong);
}

function appendStrikethroughElement(container: HTMLElement, text: string) {
  const strike = document.createElement('span');
  strike.className = 'cm-md-strikethrough';
  strike.textContent = text;
  container.append(strike);
}

function appendSourceHighlightElement(container: HTMLElement, text: string) {
  const highlight = document.createElement('span');
  highlight.className = 'cm-md-source-highlight';
  highlight.textContent = text;
  container.append(highlight);
}

function appendInlineCodeElement(container: HTMLElement, text: string) {
  const code = document.createElement('code');
  code.className = 'cm-md-inline-code';
  code.textContent = text;
  container.append(code);
}

function appendAutolinkElement(container: HTMLElement, linkText: string, href: string) {
  const link = document.createElement('span');
  link.className = 'cm-md-link-text';
  link.dataset.mdLinkUrl = href;
  link.textContent = linkText;
  container.append(link);
}

function appendUnsafeLinkElement(container: HTMLElement, linkText: string) {
  const link = document.createElement('span');
  link.className = 'cm-md-link-text cm-md-link-text-unsafe';
  link.textContent = linkText;
  container.append(link);
}

function appendWikiLinkElement(container: HTMLElement, label: string, title: string) {
  const link = document.createElement('span');
  link.className = 'cm-md-link-text';
  link.dataset.mdLinkNodeTitle = title;
  link.textContent = label;
  container.append(link);
}

function appendEmbedElement(container: HTMLElement, label: string, target: string) {
  const embed = document.createElement('span');
  embed.className = 'cm-md-link-text';
  embed.dataset.mdEmbedTarget = target;
  embed.textContent = label;
  container.append(embed);
}

function appendFootnoteElement(container: HTMLElement, label: string, note: string | null) {
  const presentation = buildFootnotePresentation({ label, note });
  const wrapper = document.createElement('span');
  wrapper.className = 'cm-md-footnote-widget';
  wrapper.dataset.mdFootnoteLabel = presentation.label;
  wrapper.dataset.mdFootnoteStatus = presentation.status;

  const marker = document.createElement('span');
  marker.className = 'cm-md-footnote-marker';
  marker.textContent = presentation.label;
  marker.setAttribute('aria-label', presentation.ariaLabel);
  if (presentation.note) marker.title = presentation.note;
  wrapper.append(marker);
  container.append(wrapper);
}

/** Replaces an element's visible text with spans that remember their source offset and carry anchor colors. */
function fillSourceMappedText(
  element: Element | Text,
  text: string,
  sourceFrom: number,
  decorations: readonly EditorTextAnchorDecoration[]
) {
  const pieces = sliceTextByAnchorClasses(decorations, sourceFrom, sourceFrom + text.length).map((piece) => {
    const span = document.createElement('span');
    if (piece.classNames.length > 0) span.className = piece.classNames.join(' ');
    span.setAttribute(MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE, String(piece.from));
    span.textContent = text.slice(piece.from - sourceFrom, piece.to - sourceFrom);
    return span;
  });
  if (element instanceof Element) element.replaceChildren(...pieces);
  else element.replaceWith(...pieces);
}

function appendCellContent(
  container: HTMLElement,
  cell: MarkdownTableCellPlan,
  decorations: readonly EditorTextAnchorDecoration[],
  references: MarkdownLinkReferenceMap
) {
  for (const segment of segmentMarkdownTableInlineText(cell.text.trim(), references)) {
    appendInlineToken(container, segment.token);
    const appended = container.lastChild;
    if (!appended || segment.token.kind === 'footnote') {
      // No verbatim text to split, so an anchored footnote is colored as a whole.
      const [piece] = sliceTextByAnchorClasses(decorations, cell.from + segment.from, cell.from + segment.to)
        .filter((entry) => entry.classNames.length > 0);
      if (piece && appended instanceof Element) appended.classList.add(...piece.classNames);
    } else if (segment.textFrom !== null) {
      fillSourceMappedText(appended as Element | Text, segment.token.text, cell.from + segment.textFrom, decorations);
    }
  }
}

function applyCellAlignment(element: HTMLElement, align: MarkdownTableCellAlignment) {
  if (align) {
    element.style.textAlign = align;
  }
}

export function createMarkdownTableCellElement(
  cell: MarkdownTableCellPlan,
  tagName: 'td' | 'th',
  decorations: readonly EditorTextAnchorDecoration[],
  references: MarkdownLinkReferenceMap = new Map()
) {
  const element = document.createElement(tagName);
  element.className = 'cm-md-table-cell';
  applyCellAlignment(element, cell.align);
  appendCellContent(element, cell, decorations, references);
  return element;
}
