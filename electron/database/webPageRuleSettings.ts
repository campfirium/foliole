import { parseHTML } from 'linkedom';

import { readWebPageRules } from '../../lib/core/database/webPageRules.js';
import { normalizeWebPageRuleScope, webPageRuleKey, webPageRuleSchema, type WebPageRule } from '../../lib/core/import/webPageRule.js';
import { isPortableWebPageSelector } from '../../lib/core/import/webPageSelector.js';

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

/** Refuses a selector the page parser cannot read, or one only this computer's parser reads. */
export function assertWebPageSelectors(selectors: (string | undefined)[]) {
  if (!selectors.every((selector) => !selector || isPortableWebPageSelector(selector))) throw new WebPageRuleError('invalid_selector');
  const { document } = parseHTML('<html><body></body></html>');
  try {
    for (const selector of selectors) if (selector) document.querySelectorAll(selector);
  } catch {
    throw new WebPageRuleError('invalid_selector');
  }
}

/** The rule as it would be saved, or why it cannot be. */
export function prepareWebPageRule(input: WebPageRuleInput): WebPageRule {
  const scope = normalizeWebPageRuleScope(input.scope);
  if (!scope) throw new WebPageRuleError('invalid_scope');
  const parsed = webPageRuleSchema.safeParse({ ...input, scope });
  if (!parsed.success) throw new WebPageRuleError('invalid_rule');
  const rule = parsed.data;
  assertWebPageSelectors([rule.content, rule.title, rule.remove]);
  return rule;
}

/** Saves the one rule of a site or path, replacing the rule it had. Only later fetches are affected. */
export function saveWebPageRule(input: WebPageRuleInput, updatedAt = new Date().toISOString()) {
  const rule = prepareWebPageRule(input);
  const { driver } = openDatabaseConnection();
  return driver.transaction((transaction) => {
    const replaced = readWebPageRules(transaction).some((saved) => saved.scope === rule.scope);
    writeJsonSetting(transaction, webPageRuleKey(rule.scope), rule, updatedAt);
    return { replaced, rule };
  });
}

/**
 * Saves a rule as edited on the desktop: one whose site or path changed takes the place of the rule it was
 * (`editing`, null for a new one). Null when another rule already has that site or path.
 */
export function replaceWebPageRule(input: WebPageRuleInput, editing: string | null, updatedAt = new Date().toISOString()) {
  const rule = prepareWebPageRule(input);
  const { driver } = openDatabaseConnection();
  return driver.transaction((transaction) => {
    const scopes = readWebPageRules(transaction).map((saved) => saved.scope);
    if (rule.scope !== editing && scopes.includes(rule.scope)) return null;
    if (editing && rule.scope !== editing && scopes.includes(editing)) {
      writeJsonSetting(transaction, webPageRuleKey(editing), null, updatedAt);
    }
    writeJsonSetting(transaction, webPageRuleKey(rule.scope), rule, updatedAt);
    return rule;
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
