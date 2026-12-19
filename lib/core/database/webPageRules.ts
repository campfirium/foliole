import { parseWebPageRule, WEB_PAGE_RULE_KEY_PREFIX, type WebPageRule } from '../import/webPageRule.js';

import type { DatabaseDriver, DatabaseRow } from './driver.js';

// Each platform writes its own record for a rule; the latest one wins. The key range stands in for a prefix
// match, so the key index is used.
const WEB_PAGE_RULES_SQL = `SELECT key, value_json FROM setting_records
  WHERE key >= '${WEB_PAGE_RULE_KEY_PREFIX}' AND key < 'web_page_rule0' AND scope = 'user_space' AND deleted_at IS NULL
  ORDER BY key, updated_at DESC, content_hash DESC`;

interface RuleRow extends DatabaseRow { key: string; value_json: string }

/** Every custom web page rule, by scope. */
export function readWebPageRules(driver: DatabaseDriver): WebPageRule[] {
  const latest = new Map<string, WebPageRule | null>();
  for (const row of driver.queryAll<RuleRow>(WEB_PAGE_RULES_SQL)) {
    if (!latest.has(row.key)) latest.set(row.key, parseWebPageRule(row.value_json));
  }
  return [...latest.values()].filter((rule): rule is WebPageRule => rule !== null);
}
