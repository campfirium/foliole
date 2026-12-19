import type http from 'node:http';

import type { WebPageRule } from '../../lib/core/import/webPageRule.js';
import { deleteWebPageRule, listWebPageRules, saveWebPageRule, WebPageRuleError } from '../database/webPageRuleSettings.js';

import {
  readAuthorizedAgentControlBody,
  recordAgentControlRequest,
  sendAgentControlInvalidRequest,
  sendAgentControlJson
} from './agentControlMutationHandlerSupport.js';
import type { AgentControlRequestHandlerOptions } from './agentControlRequestHandler.js';

type Body = Record<string, unknown>;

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
  run: (body: Body) => { error: string; status: number } | { payload: Body } | null
) {
  const body = await readAuthorizedAgentControlBody(request, response, options, capability);
  if (!body) return;
  let result: ReturnType<typeof run>;
  try {
    result = run(body);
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
