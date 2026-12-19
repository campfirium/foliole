import type { WebPageRule } from '../core/import/webPageRule.js';

export const NATIVE_WEB_PAGE_RULE_COMMANDS = {
  listWebPageRules: 'list_web_page_rules',
  saveWebPageRule: 'save_web_page_rule',
  deleteWebPageRule: 'delete_web_page_rule'
} as const;

/** A subscription whose posts a CSS selector picks from a page. */
export interface WebPageListRule {
  pageUrl: string;
  subscriptionId: string;
  title: string;
}

export interface WebPageRuleOverview {
  /** Empty while Feed is off: there is no subscription to open then. */
  lists: WebPageListRule[];
  rules: WebPageRule[];
}

export type WebPageRuleField = 'content' | 'remove' | 'scope' | 'title';

/** What was typed, before its site is brought to the canonical form. */
export interface WebPageRuleDraft {
  content: string;
  remove: string;
  scope: string;
  title: string;
}

export interface WebPageRuleSaveArgs {
  draft: WebPageRuleDraft;
  /** The scope of the rule being edited; null adds one. */
  editing: string | null;
}

export type WebPageRuleSaveResult =
  | { rule: WebPageRule; status: 'saved' }
  | { field: WebPageRuleField; status: 'invalid' }
  /** Another rule covers exactly this site or path, and saving would replace it unseen. */
  | { status: 'scope_taken' };

export interface NativeWebPageRuleCommandMap {
  [NATIVE_WEB_PAGE_RULE_COMMANDS.listWebPageRules]: { args: undefined; result: WebPageRuleOverview };
  [NATIVE_WEB_PAGE_RULE_COMMANDS.saveWebPageRule]: { args: WebPageRuleSaveArgs; result: WebPageRuleSaveResult };
  [NATIVE_WEB_PAGE_RULE_COMMANDS.deleteWebPageRule]: { args: { scope: string }; result: boolean };
}
