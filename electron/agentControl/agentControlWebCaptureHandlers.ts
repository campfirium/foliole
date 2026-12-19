import type http from 'node:http';

import type { WebPageRule } from '../../lib/core/import/webPageRule.js';
import type { FeedFullTextStatus } from '../../lib/platform/nativeFeedContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import {
  assertWebPageSelectors, deleteWebPageRule, listWebPageRules, prepareWebPageRule, saveWebPageRule, WebPageRuleError
} from '../database/webPageRuleSettings.js';
import type { FeedPostReference } from '../feed/feedRefetch.js';
import { loadFeedFetchSettings, refetchFeedPostNow } from '../feed/feedRuntime.js';
import { inspectWebLink, type WebLinkInspectRequest } from '../import/webLinkInspect.js';

import {
  readAuthorizedAgentControlBody,
  recordAgentControlRequest,
  sendAgentControlInvalidRequest,
  sendAgentControlJson
} from './agentControlMutationHandlerSupport.js';
import type { AgentControlRequestHandlerOptions } from './agentControlRequestHandler.js';

type Body = Record<string, unknown>;
type HandlerResult = { error: string; status: number } | { payload: Body } | null;

function optionalText(value: unknown) {
  return value === undefined || value === null || typeof value === 'string';
}

function projectRule(rule: WebPageRule) {
  return {
    content_selector: rule.content,
    remove_selector: rule.remove ?? null,
    scope: rule.scope,
    title_selector: rule.title ?? null
  };
}

/** Reads the body, runs the operation, and answers a rule the app cannot accept with its reason. */
async function handle(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions,
  capability: string,
  run: (body: Body) => HandlerResult | Promise<HandlerResult>
) {
  const body = await readAuthorizedAgentControlBody(request, response, options, capability);
  if (!body) return;
  let result: HandlerResult;
  try {
    result = await run(body);
  } catch (error) {
    if (!(error instanceof WebPageRuleError)) throw error;
    result = { error: error.category, status: 400 };
  }
  if (!result) return sendAgentControlInvalidRequest(request, response, options, capability);
  if ('error' in result) {
    recordAgentControlRequest({ capability, errorCategory: result.error, options, request, result: 'failed' });
    return sendAgentControlJson(response, result.status, { error: result.error });
  }
  recordAgentControlRequest({ capability, options, request, result: 'success' });
  sendAgentControlJson(response, 200, result.payload);
}

export function handleWebCaptureRulesSave(
  request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions
) {
  return handle(request, response, options, 'webCapture.saveRule', (body) => {
    const { content_selector: content, remove_selector: remove, scope, title_selector: title } = body;
    if (typeof scope !== 'string' || typeof content !== 'string' || !optionalText(remove) || !optionalText(title)) return null;
    const saved = saveWebPageRule({
      content, scope, ...(remove ? { remove: remove as string } : {}), ...(title ? { title: title as string } : {})
    });
    return { payload: { replaced: saved.replaced, rule: projectRule(saved.rule) } };
  });
}

export function handleWebCaptureRulesList(
  request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions
) {
  return handle(request, response, options, 'webCapture.listRules', () => ({ payload: { rules: listWebPageRules().map(projectRule) } }));
}

export function handleWebCaptureRulesDelete(
  request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions
) {
  return handle(request, response, options, 'webCapture.deleteRule', (body) => {
    if (typeof body.scope !== 'string') return null;
    return deleteWebPageRule(body.scope) ? { payload: { deleted: true } } : { error: 'rule_not_found', status: 404 };
  });
}

function isPosition(value: unknown): value is number | undefined {
  return value === undefined || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
}

function readPublicPageUrl(value: unknown) {
  try {
    const url = new URL(String(value));
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** What to look at: the article with the saved rules or a rule to try, or one part of the page's HTML. */
function readInspectRequest(body: Body): WebLinkInspectRequest | { error: string } | null {
  const { content_selector: content, find, limit, offset, remove_selector: remove, selector, show, title_selector: title } = body;
  if (![content, find, remove, selector, title].every(optionalText) || !isPosition(limit) || !isPosition(offset)) return null;
  if (show !== undefined && show !== 'article' && show !== 'page') return null;
  const url = readPublicPageUrl(body.url);
  if (!url) return { error: 'invalid_url' };
  const tested = Boolean(content || remove || title);
  if ([tested, find, selector, show === 'page'].filter(Boolean).length > 1) return { error: 'conflicting_options' };
  const request: WebLinkInspectRequest = { limit, offset, url: url.toString() };
  if (tested) {
    if (!content) return { error: 'missing_content_selector' };
    request.testRule = prepareWebPageRule({
      content: content as string, scope: url.origin,
      ...(remove ? { remove: remove as string } : {}), ...(title ? { title: title as string } : {})
    });
  }
  if (selector) {
    assertWebPageSelectors([selector as string]);
    request.part = { kind: 'selector', selector: selector as string };
  } else if (find) request.part = { kind: 'find', text: find as string };
  else if (show === 'page') request.part = { kind: 'page' };
  return request;
}

/** Waits for the website, so it runs without holding the library; only reading the saved rules takes it. */
export function handleWebCaptureInspect(
  request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions
) {
  return handle(request, response, options, 'webCapture.inspect', async (body) => {
    const inspect = readInspectRequest(body);
    if (!inspect) return null;
    if ('error' in inspect) return { error: inspect.error, status: 400 };
    return { payload: await inspectWebLink(inspect) };
  });
}

const REFETCH_REFUSALS: Partial<Record<FeedFullTextStatus, string>> = {
  in_library: 'post_in_library',
  not_fetcher: 'post_fetched_by_another_computer'
};

function readPostReference(body: Body): FeedPostReference | { error: string } | null {
  const { id, url } = body;
  if (!optionalText(id) || !optionalText(url) || Boolean(id) === Boolean(url)) return null;
  if (id) return { id: id as string };
  return readPublicPageUrl(url) ? { url: url as string } : { error: 'invalid_url' };
}

/** Waits for the website like an inspection, then replaces the body of the one Feed post. */
export function handleWebCaptureRefetchPost(
  request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions
) {
  return handle(request, response, options, 'webCapture.refetchPost', async (body) => {
    const reference = readPostReference(body);
    if (!reference) return null;
    if ('error' in reference) return { error: reference.error, status: 400 };
    if (!await runWithDatabaseConnectionOwner(() => loadFeedFetchSettings().enabled)) return { error: 'feed_disabled', status: 409 };
    const outcome = await refetchFeedPostNow(reference);
    if (outcome.kind === 'not-found') return { error: 'post_not_found', status: 404 };
    if (outcome.kind === 'several') {
      return { payload: { posts: outcome.posts.map(({ id, siteName, title }) => ({ id, site_name: siteName, title })), status: 'several_posts' } };
    }
    const { post, result } = outcome;
    const refusal = REFETCH_REFUSALS[result.status];
    if (refusal) return { error: refusal, status: 409 };
    return { payload: {
      id: post.id, message: result.message, rule: result.rule ?? null,
      status: result.status === 'not_longer' ? 'unchanged' : result.status, title: post.title, url: post.url,
      word_count: post.wordCount, word_count_before: post.wordCountBefore
    } };
  });
}
