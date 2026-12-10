import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { FeedFetch } from './feedHttp.js';

export const oauthToken = 'oauth-test-token';
export const testUrl = 'https://foliole-cloud-fetching.chosen.workers.dev';
export const previousTestUrl = 'https://foliole-feed-buffer.chosen.workers.dev';
const root = '/client/v4/accounts/owner';
const database = root + '/d1/database';
const accountSubdomain = root + '/workers/subdomain';

function initialState() {
  return {
    accounts: [{ id: 'owner', name: 'Owner' }],
    subdomain: 'chosen' as string | null,
    deploymentName: 'foliole-cloud-fetching',
    database: null as { uuid: string; unread: string[] } | null,
    worker: null as { token: string; databaseId: string } | null,
    expectedCode: 'worker source',
    revoked: false,
    pushed: [] as { id: string; url: string }[],
    edgeResponses: [] as Array<number | { protocol: number }>,
    deleteDatabaseStatus: 200,
    scheduleStatus: 200,
    seen: [] as string[]
  };
}

type FixtureState = ReturnType<typeof initialState>;

async function uploadWorker(state: FixtureState, incoming: IncomingMessage, response: ServerResponse, bytes: Buffer) {
  const request = new Request('http://localhost', {
    method: 'PUT', headers: { 'content-type': incoming.headers['content-type'] ?? '' }, body: new Uint8Array(bytes)
  });
  const form = await request.formData();
  const metadata = JSON.parse(String(form.get('metadata')));
  const worker = form.get('worker.js');
  if (!(worker instanceof Blob) || worker.type !== 'application/javascript+module' || (await worker.text()) !== state.expectedCode
    || metadata.main_module !== 'worker.js' || metadata.compatibility_date !== '2026-10-01') {
    return cloud(response, null, 400);
  }
  const [db, secret] = metadata.bindings;
  if (db.type !== 'd1' || db.name !== 'DB' || db.id !== state.database?.uuid
    || secret.type !== 'secret_text' || secret.name !== 'CLOUD_FETCH_TOKEN') return cloud(response, null, 400);
  state.worker = { token: secret.text, databaseId: db.id };
  return cloud(response);
}

function cloud(response: ServerResponse, result: unknown = null, status = 200, message = '') {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ success: status === 200, result, errors: [{ message }] }));
}

async function handle(state: FixtureState, incoming: IncomingMessage, response: ServerResponse) {
  const { method, url, headers } = incoming;
  const pathname = url?.split('?')[0];
  const script = root + '/workers/scripts/' + state.deploymentName;
  state.seen.push(`${method} ${url}`);
  if (pathname === '/v1/status') {
    const expected = state.worker && `Bearer ${state.worker.token}`;
    const status = headers.authorization === expected ? state.edgeResponses.shift() ?? { protocol: 2 } : 401;
    response.writeHead(typeof status === 'number' ? status : 200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(status));
    return;
  }
  if (pathname?.startsWith('/v1/')) return handleCollect(state, incoming, response);
  if (state.revoked || headers.authorization !== `Bearer ${oauthToken}`) return cloud(response, null, 403);
  if (pathname === '/client/v4/accounts') return cloud(response, state.accounts);
  if (pathname === '/client/v4/accounts/other/workers/subdomain') return cloud(response, { subdomain: 'other' });
  if (pathname === accountSubdomain && method === 'GET') {
    return state.subdomain ? cloud(response, { subdomain: state.subdomain }) : cloud(response, null, 404);
  }
  const body: Uint8Array[] = [];
  for await (const chunk of incoming) body.push(chunk);
  const bytes = Buffer.concat(body);
  if (pathname === accountSubdomain && method === 'PUT') {
    const { subdomain } = JSON.parse(bytes.toString());
    if (subdomain === 'occupied') return cloud(response, null, 409);
    if (subdomain === 'terms') return cloud(response, null, 403, 'Accept the Workers terms first');
    state.subdomain = subdomain;
    return cloud(response, { subdomain });
  }
  if (pathname === database && method === 'GET') {
    const result = state.database && url?.endsWith('?name=' + state.deploymentName)
      ? [{ name: state.deploymentName, uuid: state.database.uuid }]
      : [];
    return cloud(response, result);
  }
  if (pathname === database && method === 'POST') {
    if (state.database || JSON.parse(bytes.toString()).name !== state.deploymentName) return cloud(response, null, 409);
    state.database = { uuid: 'db-id', unread: [] };
    return cloud(response, state.database);
  }
  if (pathname === script && method === 'PUT') return uploadWorker(state, incoming, response, bytes);
  if (pathname === script + '/subdomain' && method === 'POST' && JSON.parse(bytes.toString()).enabled) return cloud(response);
  if (pathname === script + '/schedules' && method === 'PUT') {
    const schedules = JSON.parse(bytes.toString());
    const valid = JSON.stringify(schedules) === JSON.stringify([{ cron: '*/5 * * * *' }, { cron: '17 3 * * *' }]);
    return cloud(response, null, valid ? state.scheduleStatus : 400);
  }
  if (pathname === script && method === 'DELETE') {
    const existed = !!state.worker;
    state.worker = null;
    return cloud(response, null, existed ? 200 : 404);
  }
  if (method === 'DELETE' && pathname === database + '/db-id') {
    if (state.deleteDatabaseStatus < 500) state.database = null;
    return cloud(response, null, state.deleteDatabaseStatus);
  }
  return cloud(response, null, 400);
}

async function handleCollect(state: FixtureState, request: IncomingMessage, response: ServerResponse) {
  if (!state.worker || request.headers.authorization !== `Bearer ${state.worker.token}`) {
    return response.writeHead(401).end();
  }
  response.setHeader('content-type', 'application/json');
  if (request.url?.startsWith('/v1/entries?')) return response.end(JSON.stringify({ cursor: 0, entries: [], hasMore: false }));
  if (request.url === '/v1/subscriptions' && request.method === 'PUT') {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const { subscriptions, version } = JSON.parse(Buffer.concat(chunks).toString());
    state.pushed = subscriptions;
    return response.end(JSON.stringify({ count: subscriptions.length, version }));
  }
  return response.writeHead(404).end();
}

export async function startCloudflareFixture() {
  const state = initialState();
  const server = createServer((request, response) => {
    void handle(state, request, response).catch(() => cloud(response, null, 500));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request: FeedFetch = (url, init) => {
    const target = new URL(url);
    return fetch(origin + target.pathname + target.search, init);
  };
  return {
    state, request,
    async close() {
      server.close();
      await once(server, 'close');
    }
  };
}
