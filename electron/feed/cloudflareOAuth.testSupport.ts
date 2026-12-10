import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { oauthToken } from './feedBufferCloudDeploy.testSupport.js';
import type { FeedFetch } from './feedHttp.js';

export const fixtureScopes = 'account-settings.read workers-scripts.write d1.write';

export async function startOAuthFixture() {
  const state = {
    authorization: null as URL | null,
    grantedScopes: fixtureScopes,
    revokedTokens: [] as string[],
    onExchange: () => undefined as void,
    onRevoke: () => undefined as void,
    exchanges: 0
  };
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const form = new URLSearchParams(Buffer.concat(chunks).toString());
    response.setHeader('content-type', 'application/json');
    if (request.url === '/oauth2/revoke') {
      state.revokedTokens.push(form.get('token') ?? '');
      state.onRevoke();
      response.end(JSON.stringify({}));
      return;
    }
    const expected = state.authorization?.searchParams;
    const valid = request.url === '/oauth2/token' && request.method === 'POST'
      && form.get('client_id') === expected?.get('client_id')
      && form.get('grant_type') === 'authorization_code'
      && form.get('code') === 'browser-code'
      && form.get('redirect_uri') === expected?.get('redirect_uri')
      && createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') === expected?.get('code_challenge');
    if (!valid) {
      response.writeHead(400).end(JSON.stringify({ error: 'invalid_grant' }));
      return;
    }
    state.exchanges += 1;
    state.onExchange();
    response.end(JSON.stringify({ access_token: oauthToken, scope: state.grantedScopes }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const nativeFetch = fetch;
  const request: FeedFetch = (url, init) => nativeFetch(origin + new URL(url).pathname, init);

  return {
    state, request,
    openExternal: async (url: string) => { state.authorization = new URL(url); },
    callback: () => {
      const required = state.authorization!.searchParams;
      const callback = new URL(required.get('redirect_uri')!);
      callback.searchParams.set('code', 'browser-code');
      callback.searchParams.set('state', required.get('state')!);
      return callback;
    },
    async close() {
      server.close();
      await once(server, 'close');
    }
  };
}
