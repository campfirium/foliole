const FOOTER_NAME = /^(?:(?:global|main|page|site|wb)[-_]?)?footer$/i;
/** How much of the detected text must be the footer's own before the page counts as having no article. */
const FOOTER_SHARE = 0.9;
/** Longer first lines are cut where a list still shows them whole. */
const LEAD_TITLE_LENGTH = 40;

/** Titles a site gives to every post alike, so they say nothing about this one. */
const SHARED_TITLES = [/^微博正文(?:\s*-\s*微博)?$/];

const withoutSpaces = (text: string) => text.replace(/\s+/g, '');

/**
 * The text of the page's own footers, read before Readability edits the document. An element that also holds an
 * article is a page wrapper with an unlucky name.
 */
export function readPageFooterText(document: Document) {
  const named = Array.from(document.querySelectorAll('footer, [role="contentinfo"], [class*="footer" i], [id*="footer" i]'));
  return named.filter((element) => (element.localName === 'footer' || element.getAttribute('role') === 'contentinfo'
      || [element.id, ...(element.getAttribute('class') ?? '').split(/\s+/)].some((name) => FOOTER_NAME.test(name)))
    && !element.querySelector('article, main, h1') && !element.closest('article, blockquote'))
    .map((element) => withoutSpaces(element.textContent ?? '')).join('\n');
}

/** An error page or a page of images alone leaves Readability only the footer's legal notices to pick. */
export function isPageFooter(html: string, footerText: string) {
  if (!footerText) return false;
  const pieces = html.split(/<[^>]*>/).map(withoutSpaces).filter(Boolean);
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const inFooter = pieces.reduce((sum, piece) => sum + (footerText.includes(piece) ? piece.length : 0), 0);
  return total > 0 && inFooter / total >= FOOTER_SHARE;
}

/** The article's title, or its opening words when the site calls every post the same. */
export function webPageArticleTitle(title: string, text: string, url: string) {
  const named = title.trim();
  if (named && !SHARED_TITLES.some((pattern) => pattern.test(named))) return named;
  const lead = (/^.+?[。！？!?](?=.)|^.+$/s.exec(text.trim())?.[0] ?? '').trim();
  const characters = Array.from(lead);
  const opening = characters.length > LEAD_TITLE_LENGTH ? `${characters.slice(0, LEAD_TITLE_LENGTH).join('')}…` : lead;
  return (named && opening) || named || new URL(url).hostname;
}
