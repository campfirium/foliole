import { z } from 'zod';

export const WEB_PAGE_RULE_KEY_PREFIX = 'web_page_rule/';

const selector = z.string().trim().min(1).max(1000);

/** Where a page's article is, as CSS selectors, for pages the automatic detection reads wrongly. */
export const webPageRuleSchema = z.object({
  /** The article body. Several matches are joined in page order. */
  content: selector,
  /** Parts of the body to leave out. */
  remove: selector.optional(),
  /** Canonical site or site and path, from `normalizeWebPageRuleScope`. */
  scope: z.string().refine((value) => normalizeWebPageRuleScope(value) === value, 'Invalid scope'),
  title: selector.optional()
}).strict();

export type WebPageRule = z.infer<typeof webPageRuleSchema>;

function siteOf(url: URL) {
  return url.host.toLowerCase().replace(/^www\./, '');
}

/**
 * The canonical form of a site (`example.com`) or a site and path (`example.com/blog`), from what a person
 * or an agent typed; null when it names neither. `www.` is ignored, every other subdomain is its own site.
 */
export function normalizeWebPageRuleScope(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /[\s?#*]/.test(trimmed)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    if (!url.hostname.includes('.')) return null;
    return `${siteOf(url)}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

/** The rule for a page's final address. Paths compare by whole segments, and the longest one wins. */
export function matchWebPageRule(rules: readonly WebPageRule[], pageUrl: string): WebPageRule | null {
  const url = new URL(pageUrl);
  const page = `${siteOf(url)}${url.pathname.replace(/\/+$/, '')}/`;
  return rules.filter((rule) => page.startsWith(`${rule.scope}/`))
    .reduce<WebPageRule | null>((best, rule) => best && best.scope.length >= rule.scope.length ? best : rule, null);
}

export function webPageRuleKey(scope: string) {
  return `${WEB_PAGE_RULE_KEY_PREFIX}${encodeURIComponent(scope)}`;
}

export function isWebPageRuleKey(key: string) {
  return /^web_page_rule\/[^:/]+$/.test(key);
}

/** A deleted rule is stored as JSON null so the removal reaches every device; a value that is no rule reads as none. */
export function parseWebPageRule(valueJson: string): WebPageRule | null {
  try {
    return webPageRuleSchema.safeParse(JSON.parse(valueJson)).data ?? null;
  } catch {
    return null;
  }
}
