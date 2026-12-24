import type { WebPageRule } from '../core/import/webPageRule.js';

import { NATIVE_COMMANDS } from './nativeCommands.js';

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

/**
 * The article of the page a link panel shows, as Markdown. `none` means it holds none so far;
 * `page` means its address is one to show as the page itself, whatever loads.
 */
export type LinkPanelArticle = ({ content: string; kind: 'article' } | { kind: 'none' | 'page' }) & {
  /** The library already holds this page. */
  inLibrary: boolean;
};

/** What became of a page saved from its link panel; `no_article` and `failed` saved nothing. */
export type LinkPanelSaveStatus = 'existing' | 'failed' | 'no_article' | 'restored' | 'saved';

export interface NativeWebPageRuleCommandMap {
  [NATIVE_COMMANDS.readLinkPanelArticle]: { args: { webContentsId: number }; result: LinkPanelArticle };
  [NATIVE_COMMANDS.saveLinkPanelPage]: { args: { webContentsId: number }; result: LinkPanelSaveStatus };
  [NATIVE_COMMANDS.listWebPageRules]: { args: undefined; result: WebPageRuleOverview };
  [NATIVE_COMMANDS.saveWebPageRule]: { args: WebPageRuleSaveArgs; result: WebPageRuleSaveResult };
  [NATIVE_COMMANDS.deleteWebPageRule]: { args: { scope: string }; result: boolean };
}
