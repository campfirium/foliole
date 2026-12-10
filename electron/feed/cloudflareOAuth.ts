import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { FeedFetch } from './feedHttp.js';

const oauthBase = 'https://dash.cloudflare.com/oauth2';
const requiredScopes = ['account-settings.read', 'workers-scripts.write', 'd1.write'];
const loopback = '127.0.0.1';
const callbackPath = '/callback';

type OAuthFailure = 'oauth-unconfigured' | 'oauth-browser' | 'oauth-loopback' | 'oauth-timeout'
  | 'oauth-denied' | 'oauth-exchange' | 'oauth-permissions' | 'oauth-revoke';

export class CloudflareOAuthError extends Error {
  constructor(readonly kind: OAuthFailure) {
    super(`Cloudflare authorization: ${kind}`);
  }
}

interface OAuthOptions {
  clientId: string;
  openExternal(url: string): Promise<void>;
  onRevocationFailure(): void;
  fetch?: FeedFetch;
  callbackTimeoutMs?: number;
}

function handleCallback(origin: string, state: string, finish: (error: unknown, code?: string) => void, closeConnections: () => void) {
  const host = new URL(origin).host;
  return (request: IncomingMessage, response: ServerResponse) => {
    let url: URL;
    try {
      url = new URL(request.url ?? '', origin);
    } catch {
      response.writeHead(400).end();
      return;
    }
    const states = url.searchParams.getAll('state');
    if (request.method !== 'GET' || request.headers.host !== host || url.origin !== origin
      || url.pathname !== callbackPath || states.length !== 1 || states[0] !== state) {
      response.writeHead(400).end();
      return;
    }
    const codes = url.searchParams.getAll('code');
    const code = codes.length === 1 && !url.searchParams.has('error') ? codes[0] : undefined;
    response.once('finish', closeConnections);
    response.writeHead(200, {
      'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8', 'referrer-policy': 'no-referrer',
      connection: 'close'
    }).end('Return to Foliole. You can close this tab.');
    if (code) finish(null, code);
    else finish(new CloudflareOAuthError('oauth-denied'));
  };
}

function receiveAuthorizationCode(options: OAuthOptions, verifier: string, signal: AbortSignal) {
  const timeout = AbortSignal.timeout(options.callbackTimeoutMs ?? 300_000);
  const deadline = AbortSignal.any([signal, timeout]);
  const state = randomBytes(16).toString('base64url');
  const server = createServer();
  server.requestTimeout = 5000;
  server.headersTimeout = 5000;

  return new Promise<{ code: string; redirectUri: string }>((resolve, reject) => {
    let finished = false;
    function finish(error: unknown, result?: { code: string; redirectUri: string }) {
      if (finished) return;
      finished = true;
      deadline.removeEventListener('abort', cancel);
      server.removeAllListeners('request');
      server.close();
      server.closeIdleConnections();
      if (result) resolve(result);
      else reject(error);
    }
    const cancel = () => {
      finish(signal.aborted ? signal.reason : new CloudflareOAuthError('oauth-timeout'));
      server.closeAllConnections();
    };
    if (deadline.aborted) {
      cancel();
      return;
    }
    deadline.addEventListener('abort', cancel, { once: true });
    server.once('error', () => finish(new CloudflareOAuthError('oauth-loopback')));
    server.listen({ host: loopback, port: 0, signal: deadline });
    void once(server, 'listening', { signal: deadline }).then(() => {
      const origin = `http://${loopback}:${(server.address() as AddressInfo).port}`;
      const redirectUri = origin + callbackPath;
      server.on('request', handleCallback(origin, state, (error, code) => {
        if (code) finish(null, { code, redirectUri });
        else finish(error);
      }, () => server.closeAllConnections()));
      return options.openExternal(`${oauthBase}/auth?${new URLSearchParams({
        client_id: options.clientId, response_type: 'code', redirect_uri: redirectUri, state,
        scope: requiredScopes.join(' '), code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url')
      })}`);
    }).catch(() => finish(new CloudflareOAuthError('oauth-browser')));
  });
}

export function createCloudflareOAuth(options: OAuthOptions) {
  const request = (pathname: string, form: Record<string, string>) => (options.fetch ?? fetch)(oauthBase + pathname, {
    method: 'POST', body: new URLSearchParams({ client_id: options.clientId, ...form }),
    credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10_000)
  });

  async function revokeGrant(token: string, hint: 'access_token' | 'refresh_token') {
    try {
      const response = await request('/revoke', { token, token_type_hint: hint });
      await response.body?.cancel();
      if (response.ok) return;
    } catch {
      // Discard transport errors that might contain request details.
    }
    throw new CloudflareOAuthError('oauth-revoke');
  }

  async function exchange(code: string, redirectUri: string, verifier: string) {
    try {
      const response = await request('/token', {
        grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier
      });
      const grant = await response.json() as { access_token?: unknown; refresh_token?: unknown; scope?: unknown } | null;
      return { ok: response.ok, grant };
    } catch {
      throw new CloudflareOAuthError('oauth-exchange');
    }
  }

  async function authorize(signal: AbortSignal) {
    if (!options.clientId) throw new CloudflareOAuthError('oauth-unconfigured');
    const verifier = randomBytes(32).toString('base64url');
    const { code, redirectUri } = await receiveAuthorizationCode(options, verifier, signal);
    signal.throwIfAborted();
    // Finish an exchange already sent so a token issued during cancellation can still be revoked.
    const { ok, grant } = await exchange(code, redirectUri, verifier);
    const token = typeof grant?.access_token === 'string' ? grant.access_token : '';
    const refresh = typeof grant?.refresh_token === 'string' ? grant.refresh_token : '';
    try {
      signal.throwIfAborted();
      if (!ok || !token) throw new CloudflareOAuthError('oauth-exchange');
      const scopes = typeof grant?.scope === 'string' ? grant.scope.split(/\s+/) : [];
      if (refresh || !requiredScopes.every((scope) => scopes.includes(scope))) {
        throw new CloudflareOAuthError('oauth-permissions');
      }
      return token;
    } catch (error) {
      await Promise.all([
        token ? revokeGrant(token, 'access_token').catch(options.onRevocationFailure) : null,
        refresh ? revokeGrant(refresh, 'refresh_token').catch(options.onRevocationFailure) : null
      ]);
      throw error;
    }
  }

  return { authorize, revoke: (token: string) => revokeGrant(token, 'access_token') };
}
