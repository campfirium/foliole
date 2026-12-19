import type { DatabaseRow } from '../../lib/core/database/driver.js';
import { isPrivateNetworkFeedUrl } from '../../lib/core/feed/cloudFetchingRules.js';
import { normalizeWebPageRuleScope } from '../../lib/core/import/webPageRule.js';
import { prepareLinksSelector } from '../agentControl/agentControlWebListRules.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { prepareWebPageRule, WebPageRuleError } from '../database/webPageRuleSettings.js';
import { openFeedDatabase } from '../feed/feedRuntime.js';
import { readPublicPageUrl } from '../import/publicPageUrl.js';

import { askAidePerson, type AideToolSession } from './aideToolSession.js';

// A page can talk Aide into putting what it read in the library into an address and opening it. Aide therefore opens
// on its own only addresses it cannot have made up; the person is asked about any other, whatever the write setting.

/** What two spellings of one address share; null for what is no web page address, which the route refuses. */
function addressKey(value: unknown) {
  const url = readPublicPageUrl(value);
  return url && `${url.host}${url.pathname.replace(/\/+$/u, '')}${url.search}`;
}

/** Addresses written in a text, also without their https:// and with punctuation or words right behind them. */
export function findWebAddresses(text: string) {
  const found = text.match(/(?:https?:\/\/|\b[a-z\d-]+(?:\.[a-z\d-]+)+)[^\s<>"'`]*/giu) ?? [];
  return found.flatMap((raw) => {
    const address = /^https?:\/\//iu.test(raw) ? raw : `https://${raw}`;
    const latin = /^[\x21-\x7e]+/u.exec(address)?.[0] ?? '';
    return [address, latin, latin.split(/[)\]]/u)[0]!].flatMap((one) => [one, one.replace(/[^\p{L}\p{N}/=&#%_-]+$/u, '')]);
  });
}

export function rememberAideWebAddresses(session: AideToolSession | undefined, addresses: Iterable<unknown>) {
  for (const address of addresses) {
    const key = addressKey(address);
    if (key) session?.webAddresses.add(key);
  }
}

function* stringsIn(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value;
  else if (value && typeof value === 'object') for (const one of Object.values(value)) yield* stringsIn(one);
}

/** Lets a reply go on to the links of a page it has opened, except into the local network. */
export function rememberAidePageLinks(session: AideToolSession | undefined, tool: string, text: string) {
  if (!session || tool !== 'inspect_web_page') return;
  const { final_url: finalUrl, html, matches, result } = JSON.parse(text) as Record<string, unknown>;
  const base = readPublicPageUrl(finalUrl);
  for (const shown of stringsIn([finalUrl, html, matches, result])) {
    const decoded = shown.replace(/&amp;/gu, '&');
    const links = [...decoded.matchAll(/\b(?:href|src)=["']([^"']+)["']/giu)]
      .flatMap(([, link]) => base && URL.canParse(link!, base) ? [new URL(link!, base).href] : []);
    rememberAideWebAddresses(session, [...links, ...findWebAddresses(decoded)]
      .filter((address) => readPublicPageUrl(address) && !isPrivateNetworkFeedUrl(address)));
  }
}

interface SourceRow extends DatabaseRow { frontmatter: string | null; source_locator: string | null }

/** Where the current articles, or the articles their excerpts and Items come from, were imported from. */
export function readAideArticleAddresses(materialIds: readonly string[]) {
  return openDatabaseConnection().driver.queryAll<SourceRow>(
    `WITH RECURSIVE chain(id) AS (
       SELECT value FROM json_each(?)
       UNION SELECT n.parent_id FROM nodes n JOIN chain ON n.id = chain.id WHERE n.parent_id IS NOT NULL
     )
     SELECT n.frontmatter, s.source_locator FROM chain JOIN nodes n ON n.id = chain.id
     LEFT JOIN import_sources s ON s.latest_node_id = n.id`,
    [JSON.stringify(materialIds)]
  ).flatMap(({ frontmatter, source_locator: locator }) => [
    locator, ...(frontmatter?.match(/^(?:link|source|source_url|url):.*$/gmiu) ?? []).flatMap(findWebAddresses)
  ]);
}

/** Whether Feed itself already fetches this address: that of a subscription or of one of its posts. */
function isFeedAddress(address: string) {
  return runWithDatabaseConnectionOwner(() => openFeedDatabase().prepare(
    `SELECT 1 FROM main.feed_subscriptions WHERE ? IN (feed_url, site_url) OR instr(feed_url, ? || '#') = 1
     UNION ALL SELECT 1 FROM feed.feed_items WHERE url = ? LIMIT 1`
  ).all(address, address, address).length > 0);
}

/** The web page a call opens, if any. */
function openedAddress(tool: string, body: Record<string, unknown>) {
  if (tool === 'inspect_web_page') return body.url;
  return tool === 'save_web_page_rule' && body.links_selector !== undefined ? body.url : undefined;
}

/** Asks the person before a page is opened at an address Aide may have made up. `shown`: they just allowed it. */
export async function mayOpenAideWebPage(
  session: AideToolSession | undefined, tool: string, body: Record<string, unknown>, options: { shown: boolean; signal?: AbortSignal | undefined }
) {
  const address = openedAddress(tool, body);
  const key = addressKey(address);
  if (!key) return true;
  if (!session) return false;
  if (options.shown) session.webAddresses.add(key);
  if (session.webAddresses.has(key) || await isFeedAddress(String(address))) return true;
  return askAidePerson(session, async () => {
    if (session.webAddresses.has(key)) return true;
    const allowed = await session.confirmOpenPage([{ arguments: { url: address }, tool: 'inspect_web_page' }], options.signal);
    if (allowed) session.webAddresses.add(key);
    return allowed;
  });
}

/** Why a rule can never be saved as given, so the person is not asked about it. */
export function findAideWebRuleProblem(tool: string, body: Record<string, unknown>) {
  if (tool !== 'save_web_page_rule' && tool !== 'delete_web_page_rule') return null;
  const { content_selector: content, links_selector: links, remove_selector: remove, scope, title_selector: title, url } = body;
  if (tool === 'delete_web_page_rule') return normalizeWebPageRuleScope(String(scope)) ? null : 'invalid_scope';
  try {
    if (links !== undefined) {
      if (content || remove || scope || title) return 'conflicting_options';
      if (!readPublicPageUrl(url)) return 'invalid_url';
      prepareLinksSelector(String(links));
    } else readAideArticleRule(body);
    return null;
  } catch (error) {
    if (error instanceof WebPageRuleError) return error.category;
    throw error;
  }
}

/** The rule for articles exactly as it would be saved. */
export function readAideArticleRule(body: Record<string, unknown>) {
  const { content_selector: content, remove_selector: remove, scope, title_selector: title } = body;
  return prepareWebPageRule({
    content: String(content), scope: String(scope),
    ...(remove ? { remove: String(remove) } : {}), ...(title ? { title: String(title) } : {})
  });
}
