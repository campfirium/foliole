/**
 * A subscription to a web page that has no feed. Which links on the page are
 * its posts is kept in the address fragment, so it travels with the
 * subscription without any schema of its own. A rule is either the shape the
 * posts' addresses share, which starts with a slash, or the CSS selector of
 * their links, which cannot start with one.
 */
const MARKER = '#foliole-list=';

export function webListAddress(pageUrl: string, rule: string) {
  const url = new URL(pageUrl);
  url.hash = '';
  return `${url.toString()}${MARKER}${encodeURIComponent(rule)}`;
}

export function webListRuleOf(address: string) {
  const at = address.indexOf(MARKER);
  if (at < 0) return null;
  try {
    return decodeURIComponent(address.slice(at + MARKER.length)) || null;
  } catch {
    return null;
  }
}

/** The part of an address that says which list of the page it follows; empty for an ordinary feed. */
export function webListFragment(address: string) {
  const at = address.indexOf(MARKER);
  return at < 0 ? '' : address.slice(at);
}

export function isWebListSelector(rule: string) {
  return !rule.startsWith('/');
}

/**
 * What posts of one list have in common: their folder, with numbers (dates,
 * ids) standing for any number; query pages also keep their name and keys.
 */
export function webLinkShape(url: URL) {
  const segments = url.pathname.split('/').filter(Boolean);
  const name = segments.pop() ?? '';
  const folder = segments.map((segment) => (/^\d+$/.test(segment) ? ':n' : segment)).join('/');
  const keys = [...url.searchParams.keys()].filter((key) => !/^utm_/i.test(key)).sort();
  return `/${folder ? `${folder}/` : ''}${keys.length ? `${name}?${keys.join('&')}` : ''}`;
}
