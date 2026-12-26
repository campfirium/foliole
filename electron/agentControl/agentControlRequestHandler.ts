import type http from 'node:http';

import { executeAideHelpTool } from '../assistant/aideHelpTool.js';
import { AIDE_HELP_ENGLISH_LABELS } from '../assistant/generated/aideHelpEnglishLabels.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';

import { recordAgentControlAuditEvent, type AgentControlAuditSink } from './agentControlAudit.js';
import { isCapabilityEnabled } from './agentControlCapabilities.js';
import { AGENT_CONTROL_LIBRARY_GENERATION_HEADER, matchesAgentControlLibraryGeneration } from './agentControlLibraryGuard.js';
import { prepareAgentControlJsonBody } from './agentControlRequestBody.js';
import {
  capabilityForProtectedPath,
  isProtectedRouteCapabilityDisabled
} from './agentControlRouteCapabilities.js';
import {
  handleAgentControlMaterialRoute,
  handleAgentControlNetworkRoute,
  handleAgentControlVirtualFolderRoute,
  handleAgentControlWebCaptureRoute
} from './agentControlRouteDispatch.js';
import { isBearerTokenAuthorized } from './agentControlToken.js';
import {
  AGENT_CONTROL_CAPABILITIES,
  AGENT_CONTROL_PROTOCOL_VERSION
} from './agentControlTypes.js';
import type { AgentControlRuntimeIdentity } from './agentControlTypes.js';
import type { AgentControlWriteNotifier } from './agentControlWriteNotifications.js';

export interface AgentControlRequestHandlerOptions {
  appVersion: string;
  auditSink: AgentControlAuditSink;
  notifyWorkspaceContentChanged?: AgentControlWriteNotifier;
  runtimeIdentity: AgentControlRuntimeIdentity;
  token: string;
}

function sendJson(response: http.ServerResponse, statusCode: number, payload: Record<string, unknown>) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(`${JSON.stringify(payload)}\n`);
}

function readCallerId(request: http.IncomingMessage) {
  const header = request.headers['x-foliole-agent-id'];
  const value = Array.isArray(header) ? header[0] : header;
  return value?.trim().slice(0, 80) || 'local-agent';
}

function isAuthorized(request: http.IncomingMessage, token: string) {
  return isBearerTokenAuthorized(request.headers.authorization, token);
}

function recordRequest(args: {
  capability: string;
  errorCategory?: string;
  options: AgentControlRequestHandlerOptions;
  request: http.IncomingMessage;
  result: 'auth_failed' | 'failed' | 'success';
  targetId?: string;
}) {
  recordAgentControlAuditEvent(args.options.auditSink, {
    capability: args.capability,
    callerId: readCallerId(args.request),
    ...(args.errorCategory ? { errorCategory: args.errorCategory } : {}),
    result: args.result,
    ...(args.targetId ? { targetId: args.targetId } : {})
  });
}

function handleHealth(request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions) {
  recordRequest({ capability: 'foundation.health', options, request, result: 'success' });
  sendJson(response, 200, {
    ok: true,
    protocol_version: AGENT_CONTROL_PROTOCOL_VERSION,
    runtime_identity: options.runtimeIdentity,
    service: 'foliole-agent-control',
    version: options.appVersion
  });
}

function requireAuthorized(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions,
  capability: string
) {
  if (isAuthorized(request, options.token)) {
    return true;
  }
  recordRequest({ capability, errorCategory: 'unauthorized', options, request, result: 'auth_failed' });
  sendJson(response, 401, { error: 'unauthorized' });
  return false;
}

function handleCapabilities(request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions) {
  const capability = 'foundation.capabilities';
  if (!requireAuthorized(request, response, options, capability)) return;
  recordRequest({ capability, options, request, result: 'success' });
  sendJson(response, 200, {
    capabilities: AGENT_CONTROL_CAPABILITIES.map((name) => ({ enabled: isCapabilityEnabled(name), name })),
    protocol_version: AGENT_CONTROL_PROTOCOL_VERSION,
    runtime_identity: options.runtimeIdentity
  });
}

function handleVerify(request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions) {
  const capability = 'foundation.auth.verify';
  if (!requireAuthorized(request, response, options, capability)) return;
  recordRequest({ capability, options, request, result: 'success' });
  sendJson(response, 200, { ok: true });
}

/** Answers from data shipped with the app, so it never waits for the library. */
async function handleGuideSearch(request: http.IncomingMessage, response: http.ServerResponse, options: AgentControlRequestHandlerOptions) {
  const capability = 'foundation.guide.search';
  if (!requireAuthorized(request, response, options, capability)) return;
  const body = await prepareAgentControlJsonBody(request);
  if (!body.ok) {
    recordRequest({ capability, errorCategory: body.errorCategory, options, request, result: 'failed' });
    sendJson(response, body.statusCode, { error: body.error });
    return;
  }
  const found = executeAideHelpTool(body.value, AIDE_HELP_ENGLISH_LABELS);
  recordRequest({
    capability,
    ...(found.ok ? {} : { errorCategory: 'invalid_arguments' }),
    options,
    request,
    result: found.ok ? 'success' : 'failed'
  });
  sendJson(response, found.ok ? 200 : 400, found.payload);
}

export function createAgentControlRequestHandler(options: AgentControlRequestHandlerOptions) {
  return (request: http.IncomingMessage, response: http.ServerResponse) => {
    void handleRequest(request, response, options).catch(() => {
      sendJson(response, 500, { error: 'internal_error' });
    });
  };
}
function readOrigin(request: http.IncomingMessage) {
  const header = request.headers.origin;
  return Array.isArray(header) ? header[0] : header;
}

function rejectDisabledCapability(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions,
  pathname: string
) {
  const capability = capabilityForProtectedPath(request.method, pathname);
  if (!capability || !isProtectedRouteCapabilityDisabled(capability)) return false;
  recordRequest({ capability, errorCategory: 'capability_disabled', options, request, result: 'failed' });
  sendJson(response, 403, { error: 'capability_disabled' });
  return true;
}

function rejectForbiddenOrigin(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions,
  pathname: string
) {
  if (!readOrigin(request)) return false;
  const capability = capabilityForProtectedPath(request.method, pathname);
  if (!capability) return false;
  recordRequest({ capability, errorCategory: 'forbidden_origin', options, request, result: 'auth_failed' });
  sendJson(response, 403, { error: 'forbidden_origin' });
  return true;
}

function rejectChangedLibrary(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions,
  capability: string
) {
  const generation = request.headers[AGENT_CONTROL_LIBRARY_GENERATION_HEADER];
  if (!Array.isArray(generation) && matchesAgentControlLibraryGeneration(generation)) return false;
  recordRequest({ capability, errorCategory: 'library_changed', options, request, result: 'failed' });
  sendJson(response, 409, { error: 'library_changed' });
  return true;
}

async function handleRequest(
  request: http.IncomingMessage,
  response: http.ServerResponse,
  options: AgentControlRequestHandlerOptions
) {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  if (rejectForbiddenOrigin(request, response, options, url.pathname)) {
    return;
  }
  if (rejectDisabledCapability(request, response, options, url.pathname)) {
    return;
  }
  if (request.method === 'GET' && url.pathname === '/agent-control/v1/health') {
    handleHealth(request, response, options);
    return;
  }
  if (request.method === 'GET' && url.pathname === '/agent-control/v1/capabilities') {
    handleCapabilities(request, response, options);
    return;
  }
  if (request.method === 'POST' && url.pathname === '/agent-control/v1/auth/verify') {
    handleVerify(request, response, options);
    return;
  }
  if (request.method === 'POST' && url.pathname === '/agent-control/v1/guide/search') {
    await handleGuideSearch(request, response, options);
    return;
  }
  const capability = capabilityForProtectedPath(request.method, url.pathname);
  if (capability && !requireAuthorized(request, response, options, capability)) return;
  if (capability) {
    await prepareAgentControlJsonBody(request, capability === 'materials.create' || capability === 'materials.update');
  }
  if (capability === 'webCapture.inspect' || capability === 'webCapture.refetchPost' || capability === 'webCapture.saveRule') {
    if (rejectChangedLibrary(request, response, options, capability)) return;
    if (await handleAgentControlNetworkRoute(request, response, options, url.pathname)) return;
  }
  if (capability && await runWithDatabaseConnectionOwner(async () => {
    if (rejectChangedLibrary(request, response, options, capability)) return true;
    if (await handleAgentControlMaterialRoute(request, response, options, url.pathname)) return true;
    if (await handleAgentControlVirtualFolderRoute(request, response, options, url.pathname)) return true;
    return handleAgentControlWebCaptureRoute(request, response, options, url.pathname);
  })) {
    return;
  }
  recordRequest({
    capability: 'foundation.route',
    errorCategory: 'not_found',
    options,
    request,
    result: 'failed'
  });
  sendJson(response, 404, { error: 'not_found' });
}
