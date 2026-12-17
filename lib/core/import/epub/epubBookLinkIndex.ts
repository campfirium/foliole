import { epubPath as path } from './epubPath.js';

/** Where each page and table-of-contents anchor of a book was placed, as plain data that crosses process boundaries. */
export interface EpubBookLinkIndex {
  /** Package path of a page -> key of the topic that opens it. */
  pages: Array<[string, string]>;
  /** `path#fragment` of an anchor that became its own topic -> that topic's key. */
  fragments: Array<[string, string]>;
  /** Topic key -> package path of the page its text came from. */
  sources: Array<[string, string]>;
}

interface SourcedNode {
  href: string;
  key: string;
}

const NON_LINEAR_PREFIX = 'non-linear::';

function stripFragment(href: string) {
  return href.split('#')[0] ?? href;
}

/** A topic key starts with the key of the page it came from; anchors and duplicates add `::` segments. */
function pageKeyOf(key: string) {
  return key.split('::')[0] ?? key;
}

export function buildEpubBookLinkIndex(sourced: readonly SourcedNode[], placed: ReadonlyArray<{ key: string }>): EpubBookLinkIndex {
  const pathByPageKey = new Map<string, string>();
  for (const node of sourced) {
    // Placeholders for table-of-contents targets outside the reading order hold no text to open.
    if (node.key.startsWith(NON_LINEAR_PREFIX)) continue;
    const pageKey = pageKeyOf(node.key);
    if (!pathByPageKey.has(pageKey)) pathByPageKey.set(pageKey, stripFragment(node.href));
  }
  const pages = new Map<string, string>();
  const firstOnPage = new Map<string, string>();
  const fragments = new Map<string, string>();
  const sources: Array<[string, string]> = [];
  for (const { key } of placed) {
    const pageKey = pageKeyOf(key);
    const pagePath = pathByPageKey.get(pageKey);
    if (!pagePath) continue;
    sources.push([key, pagePath]);
    if (!firstOnPage.has(pagePath)) firstOnPage.set(pagePath, key);
    if (key === pageKey) {
      if (!pages.has(pagePath)) pages.set(pagePath, key);
      continue;
    }
    const fragment = key.slice(pageKey.length + 2).split('::')[0];
    if (fragment && !fragments.has(`${pagePath}#${fragment}`)) fragments.set(`${pagePath}#${fragment}`, key);
  }
  // A page cut entirely at its anchors has no topic of its own; its first section opens it.
  for (const [pagePath, key] of firstOnPage) if (!pages.has(pagePath)) pages.set(pagePath, key);
  return { pages: [...pages], fragments: [...fragments], sources };
}

export interface EpubBookLinkLookup {
  /** Key of the topic a link points to, or null when it leaves the imported book. */
  resolve(href: string, sourceKey: string | null): string | null;
}

function decodePath(value: string) {
  try {
    return decodeURI(value);
  } catch {
    return value;
  }
}

export function createEpubBookLinkLookup(index: EpubBookLinkIndex): EpubBookLinkLookup {
  const pages = new Map(index.pages);
  const fragments = new Map(index.fragments);
  const sources = new Map(index.sources);
  const pagesByName = new Map<string, string[]>();
  for (const pagePath of pages.keys()) {
    const name = path.posix.basename(pagePath);
    pagesByName.set(name, [...(pagesByName.get(name) ?? []), pagePath]);
  }
  const findPage = (target: string, sourceKey: string | null) => {
    const sourcePath = sourceKey ? sources.get(sourceKey) : undefined;
    if (sourcePath) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(sourcePath), target));
      if (pages.has(resolved)) return resolved;
    }
    // Text gathered from several pages may not know its own page; a file name unique in the book still names one.
    const named = pagesByName.get(path.posix.basename(target));
    return named?.length === 1 ? named[0]! : null;
  };
  return {
    resolve(href, sourceKey) {
      const hashAt = href.indexOf('#');
      const target = decodePath(hashAt < 0 ? href : href.slice(0, hashAt));
      const fragment = hashAt < 0 ? '' : decodePath(href.slice(hashAt + 1));
      const pagePath = target ? findPage(target, sourceKey) : null;
      if (!pagePath) return null;
      return (fragment ? fragments.get(`${pagePath}#${fragment}`) : undefined) ?? pages.get(pagePath) ?? null;
    }
  };
}
