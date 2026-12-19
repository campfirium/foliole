import { webListFragment } from '../../lib/core/feed/webListRule.js';
import {
  NATIVE_WEB_PAGE_RULE_COMMANDS, type WebPageRuleDraft, type WebPageRuleField, type WebPageRuleOverview, type WebPageRuleSaveResult
} from '../../lib/platform/nativeWebPageRuleContract.js';
import { deleteWebPageRule, listWebPageRules, prepareWebPageRule, replaceWebPageRule, WebPageRuleError } from '../database/webPageRuleSettings.js';
import { loadFeedFetchSettings } from '../feed/feedRuntime.js';
import { listWebListRules } from '../feed/feedWebListRuntime.js';

import { asNullableString, asString } from './commandParsers.js';

function loadOverview(): WebPageRuleOverview {
  const lists = loadFeedFetchSettings().enabled ? listWebListRules() : [];
  return {
    lists: lists.map(({ subscription: { feedUrl, id, title } }) => ({
      pageUrl: feedUrl.slice(0, feedUrl.length - webListFragment(feedUrl).length), subscriptionId: id, title
    })),
    rules: listWebPageRules()
  };
}

function readDraft(value: unknown): WebPageRuleDraft {
  const { content, remove, scope, title } = value as Record<string, unknown>;
  return {
    content: asString(content, 'content').trim(), remove: asString(remove, 'remove').trim(),
    scope: asString(scope, 'scope').trim(), title: asString(title, 'title').trim()
  };
}

function isAccepted(rule: { content: string; scope: string }) {
  try {
    prepareWebPageRule(rule);
    return true;
  } catch (error) {
    if (error instanceof WebPageRuleError) return false;
    throw error;
  }
}

/** The first field that cannot be saved, each selector tried on its own. */
function findInvalidField({ content, remove, scope, title }: WebPageRuleDraft): WebPageRuleField | null {
  const selector = (value: string) => isAccepted({ content: value, scope: 'example.com' });
  if (!isAccepted({ content: 'body', scope })) return 'scope';
  if (!selector(content)) return 'content';
  if (title && !selector(title)) return 'title';
  return remove && !selector(remove) ? 'remove' : null;
}

function save(args: Record<string, unknown>): WebPageRuleSaveResult {
  const draft = readDraft(args.draft);
  const field = findInvalidField(draft);
  if (field) return { field, status: 'invalid' };
  const { content, remove, scope, title } = draft;
  const rule = replaceWebPageRule(
    { content, scope, ...(remove ? { remove } : {}), ...(title ? { title } : {}) }, asNullableString(args.editing, 'editing')
  );
  return rule ? { rule, status: 'saved' } : { status: 'scope_taken' };
}

export function handleWebPageRuleCommand(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_WEB_PAGE_RULE_COMMANDS.listWebPageRules) return loadOverview();
  if (command === NATIVE_WEB_PAGE_RULE_COMMANDS.saveWebPageRule) return save(args);
  if (command === NATIVE_WEB_PAGE_RULE_COMMANDS.deleteWebPageRule) return deleteWebPageRule(asString(args.scope, 'scope'));
  return undefined;
}
