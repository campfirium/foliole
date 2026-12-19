import { parseHTML } from 'linkedom';

import { readWebPageRules } from '../../lib/core/database/webPageRules.js';
import { normalizeWebPageRuleScope, webPageRuleKey, webPageRuleSchema, type WebPageRule } from '../../lib/core/import/webPageRule.js';

import { openDatabaseConnection } from './connection.js';
import { writeJsonSetting } from './settingsStore.js';

export class WebPageRuleError extends Error {
  constructor(readonly category: 'invalid_rule' | 'invalid_scope' | 'invalid_selector') {
    super(category);
  }
}

export interface WebPageRuleInput {
  content: string;
  remove?: string;
  /** A site, or a site and path, however it was typed. */
  scope: string;
  title?: string;
}

export function listWebPageRules(): WebPageRule[] {
  return readWebPageRules(openDatabaseConnection().driver);
}

function assertSelectors(rule: WebPageRule) {
  const { document } = parseHTML('<html><body></body></html>');
  try {
    for (const selector of [rule.content, rule.title, rule.remove]) if (selector) document.querySelectorAll(selector);
  } catch {
    throw new WebPageRuleError('invalid_selector');
  }
}

/** Saves the one rule of a site or path, replacing the rule it had. Only later fetches are affected. */
export function saveWebPageRule(input: WebPageRuleInput, updatedAt = new Date().toISOString()) {
  const scope = normalizeWebPageRuleScope(input.scope);
  if (!scope) throw new WebPageRuleError('invalid_scope');
  const parsed = webPageRuleSchema.safeParse({ ...input, scope });
  if (!parsed.success) throw new WebPageRuleError('invalid_rule');
  const rule = parsed.data;
  assertSelectors(rule);
  const { driver } = openDatabaseConnection();
  return driver.transaction((transaction) => {
    const replaced = readWebPageRules(transaction).some((saved) => saved.scope === scope);
    writeJsonSetting(transaction, webPageRuleKey(scope), rule, updatedAt);
    return { replaced, rule };
  });
}

/** Removes a rule; false when the site or path has none. */
export function deleteWebPageRule(scopeInput: string, updatedAt = new Date().toISOString()) {
  const scope = normalizeWebPageRuleScope(scopeInput);
  if (!scope) throw new WebPageRuleError('invalid_scope');
  const { driver } = openDatabaseConnection();
  return driver.transaction((transaction) => {
    if (!readWebPageRules(transaction).some((saved) => saved.scope === scope)) return false;
    writeJsonSetting(transaction, webPageRuleKey(scope), null, updatedAt);
    return true;
  });
}
