import { getFeedItem } from '../../lib/core/feed/feedStore.js';
import { webListRuleOf } from '../../lib/core/feed/webListRule.js';
import { normalizeWebPageRuleScope, type WebPageRule } from '../../lib/core/import/webPageRule.js';
import type { NativeAssistantWriteChange, NativeAssistantWriteChangeDetail } from '../../lib/platform/nativeAssistantContract.js';
import { listWebPageRules } from '../database/webPageRuleSettings.js';
import { openFeedDatabase } from '../feed/feedRuntime.js';
import { listSubscriptionsToPage } from '../feed/feedWebListRuntime.js';

import type { AideWriteRequest } from './aideToolSession.js';
import { readAideArticleRule } from './aideWebAccess.js';

function ruleDetails(rule: WebPageRule): NativeAssistantWriteChangeDetail[] {
  return [
    { field: 'contentSelector', value: rule.content },
    ...(rule.title ? [{ field: 'titleSelector' as const, value: rule.title }] : []),
    ...(rule.remove ? [{ field: 'removeSelector' as const, value: rule.remove }] : [])
  ];
}

function savedRule(scope: string | null) {
  return listWebPageRules().find((rule) => rule.scope === scope);
}

function describeArticleRule(args: Record<string, unknown>, tool: string): NativeAssistantWriteChange[] {
  const rule = readAideArticleRule(args);
  const replaced = savedRule(rule.scope);
  return [
    { details: ruleDetails(rule), target: rule.scope, tool },
    ...(replaced ? [{ details: ruleDetails(replaced), target: rule.scope, tool: 'replace_web_page_rule' }] : [])
  ];
}

// The page may turn out to have moved, so the card says what it knows now and that a subscription is added if needed.
function describeListRule(args: Record<string, unknown>): NativeAssistantWriteChange[] {
  const url = String(args.url);
  const followed = listSubscriptionsToPage(url).filter(({ id }) => args.id === undefined || id === args.id);
  const replaced = followed.flatMap(({ feedUrl, title }) => {
    const value = webListRuleOf(feedUrl);
    return value ? [{ details: [{ field: 'linksSelector' as const, value }], target: title, tool: 'replace_web_page_rule' }] : [];
  });
  return [{
    details: [
      { field: 'linksSelector', value: String(args.links_selector).trim() },
      ...followed.map(({ title }) => ({ field: 'subscription' as const, value: title }))
    ],
    target: url, tool: 'follow_web_page_posts'
  }, ...replaced];
}

/** What the confirmation card shows for the web page tools, in full; null for any other tool. */
export function describeAideWebChange({ arguments: args, tool }: AideWriteRequest): NativeAssistantWriteChange[] | null {
  if (tool === 'inspect_web_page') return [{ details: [], target: new URL(String(args.url)).href, tool }];
  if (tool === 'save_web_page_rule') return args.links_selector === undefined ? describeArticleRule(args, tool) : describeListRule(args);
  if (tool === 'delete_web_page_rule') {
    const scope = normalizeWebPageRuleScope(String(args.scope));
    const rule = savedRule(scope);
    return [{ details: rule ? ruleDetails(rule) : [], target: scope ?? String(args.scope), tool }];
  }
  if (tool !== 'refetch_feed_post') return null;
  const title = args.id === undefined ? null : getFeedItem(openFeedDatabase(), String(args.id))?.title;
  return [{ details: [], target: title || String(args.url ?? args.id), tool }];
}
