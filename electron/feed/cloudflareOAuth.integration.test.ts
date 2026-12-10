// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createCloudflareOAuth } from './cloudflareOAuth.js';
import { fixtureScopes, startOAuthFixture } from './cloudflareOAuth.testSupport.js';
import { oauthToken } from './feedBufferCloudDeploy.testSupport.js';

let server: Awaited<ReturnType<typeof startOAuthFixture>>;
beforeEach(async () => { server = await startOAuthFixture(); });
afterEach(async () => { await server.close(); });

async function begin(timeout?: number) {
  const cancel = new AbortController();
  const oauth = createCloudflareOAuth({
    clientId: 'test-client', openExternal: server.openExternal, onRevocationFailure: vi.fn(), fetch: server.request,
    ...(timeout ? { callbackTimeoutMs: timeout } : {})
  });
  const result = oauth.authorize(cancel.signal);
  void result.catch(() => undefined);
  await vi.waitFor(() => expect(server.state.authorization).not.toBeNull(), { interval: 5 });
  return { cancel, oauth, result, callback: server.callback() };
}

it('uses dynamic IPv4 loopback and S256, rejects an invalid state, and accepts one callback', async () => {
  const { oauth, result, callback } = await begin();
  const params = server.state.authorization!.searchParams;
  expect(params.get('scope')).toBe(fixtureScopes);
  expect(params.get('code_challenge_method')).toBe('S256');
  expect(params.get('state')).toMatch(/^[\w-]{22}$/);
  expect(callback.hostname).toBe('127.0.0.1');
  expect(Number(callback.port)).toBeGreaterThan(0);
  const wrong = new URL(callback);
  wrong.searchParams.set('state', 'wrong');
  expect((await fetch(wrong)).status).toBe(400);
  expect(server.state.exchanges).toBe(0);
  expect((await fetch(callback)).status).toBe(200);
  await expect(result).resolves.toBe(oauthToken);
  await expect(fetch(callback)).rejects.toThrow();
  await oauth.revoke(oauthToken);
  expect(server.state.revokedTokens).toEqual([oauthToken]);
});

it('does not exchange a denied browser authorization', async () => {
  const { result, callback } = await begin();
  callback.searchParams.delete('code');
  callback.searchParams.set('error', 'access_denied');
  await fetch(callback);
  await expect(result).rejects.toMatchObject({ kind: 'oauth-denied' });
  expect(server.state.exchanges).toBe(0);
});

it('revokes an issued token before reporting missing permissions', async () => {
  server.state.grantedScopes = 'account-settings.read d1.write';
  const { result, callback } = await begin();
  await fetch(callback);
  await expect(result).rejects.toMatchObject({ kind: 'oauth-permissions' });
  expect(server.state.revokedTokens).toEqual([oauthToken]);
});

it('closes the listener on cancellation', async () => {
  const { cancel, result, callback } = await begin();
  cancel.abort();
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  await expect(fetch(callback)).rejects.toThrow();
  expect(server.state.exchanges).toBe(0);
});

it('closes the listener after the callback deadline', async () => {
  const { result, callback } = await begin(100);
  await expect(result).rejects.toMatchObject({ kind: 'oauth-timeout' });
  await expect(fetch(callback)).rejects.toThrow();
  expect(server.state.exchanges).toBe(0);
});

it('revokes a token issued while cancellation races the exchange response', async () => {
  const { cancel, result, callback } = await begin();
  server.state.onExchange = () => cancel.abort();
  await fetch(callback);
  await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  expect(server.state.revokedTokens).toEqual([oauthToken]);
});
