/**
 * The Referer an article's image request carries, for image hosts that refuse hotlinking. It is the article page's
 * origin only (the browser default for a cross-site image), and never leaves an https page for a plain http image.
 * Anything that is not a web page answers null.
 */
export function remoteImageReferer(pageUrl: string | null | undefined, imageUrl: string): string | null {
  try {
    const page = new URL(pageUrl ?? '');
    const image = new URL(imageUrl);
    if (!['http:', 'https:'].includes(page.protocol) || page.username || page.password) return null;
    if (page.protocol === 'https:' && image.protocol !== 'https:') return null;
    return `${page.origin}/`;
  } catch {
    return null;
  }
}
