// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createFeedBufferCloudDeploy, type FeedBufferCloudSession } from './feedBufferCloudDeploy.js';
import { oauthToken, previousTestUrl, startCloudflareFixture, testUrl } from './feedBufferCloudDeploy.testSupport.js';

let cloud: Awaited<ReturnType<typeof startCloudflareFixture>>;

beforeEach(async () => { cloud = await startCloudflareFixture(); });
afterEach(async () => { await cloud.close(); });

function openSession(initial: { url: string; token: string } | null = null) {
  let connection = initial;
  const controller = new AbortController();
  const session = {
    signal: controller.signal,
    chooseAccount: vi.fn<FeedBufferCloudSession['chooseAccount']>(),
    chooseSubdomain: vi.fn<FeedBufferCloudSession['chooseSubdomain']>(),
    progress: vi.fn<FeedBufferCloudSession['progress']>(),
    commit: vi.fn<FeedBufferCloudSession['commit']>(async (next) => { connection = next; })
  };
  const dependencies = {
    authorize: vi.fn(async () => oauthToken),
    revoke: vi.fn(async () => undefined),
    onRevocationFailure: vi.fn(),
    readWorker: async () => 'worker source',
    wait: vi.fn(async () => undefined),
    fetch: cloud.request
  };
  return {
    run: createFeedBufferCloudDeploy(dependencies), session, dependencies,
    cancel: () => controller.abort(), current: () => connection
  };
}

it('publishes the Worker and schedules, waits for its protocol and commits the connection using only the Worker token', async () => {
  cloud.state.edgeResponses = [503, { protocol: 1 }, { protocol: 2 }];
  const attempt = openSession();
  await attempt.run({ kind: 'connect' }, attempt.session);
  const connection = attempt.current();
  expect(connection).toEqual({ url: testUrl, token: expect.stringMatching(/^[a-f0-9]{48}$/) });
  expect(cloud.state.worker).toEqual({ token: connection?.token, databaseId: 'db-id' });
  expect(attempt.dependencies.wait.mock.calls).toEqual([[1000, attempt.session.signal], [2000, attempt.session.signal]]);
  expect(attempt.dependencies.revoke).toHaveBeenCalledExactlyOnceWith(oauthToken);
});

it('waits for account selection, validates the subdomain and resumes after conflicts or Workers terms', async () => {
  cloud.state.accounts.push({ id: 'other', name: 'Other' });
  cloud.state.subdomain = null;
  const attempt = openSession();
  attempt.session.chooseAccount.mockResolvedValue('owner');
  attempt.session.chooseSubdomain.mockResolvedValueOnce('invalid.name').mockResolvedValueOnce('occupied')
    .mockResolvedValueOnce('terms').mockResolvedValueOnce('chosen');
  await attempt.run({ kind: 'connect' }, attempt.session);
  expect(attempt.session.chooseAccount).toHaveBeenCalledWith(cloud.state.accounts, attempt.session.signal);
  const issues = attempt.session.chooseSubdomain.mock.calls.map(([prompt]) => prompt.issue);
  expect(issues).toEqual([undefined, 'invalid-subdomain', 'subdomain-conflict', 'workers-terms']);
  expect(attempt.current()?.url).toBe(testUrl);
});

it('retains the saved connection on failed deployment, then retries using the D1 already created', async () => {
  const previous = { url: 'https://previous.example.com', token: 'previous-worker-token' };
  const attempt = openSession(previous);
  cloud.state.scheduleStatus = 503;
  await expect(attempt.run({ kind: 'connect', current: previous }, attempt.session)).rejects.toMatchObject({ kind: 'unavailable' });
  expect(attempt.session.commit).not.toHaveBeenCalled();
  expect(attempt.current()).toEqual(previous);
  expect(attempt.dependencies.revoke).toHaveBeenCalledExactlyOnceWith(oauthToken);
  const database = cloud.state.database;
  database?.unread.push('uncollected');
  cloud.state.scheduleStatus = 200;

  await attempt.run({ kind: 'connect', current: previous }, attempt.session);
  expect(cloud.state.database).toBe(database);
  expect(cloud.state.database?.unread).toEqual(['uncollected']);
  expect(cloud.state.seen.filter((line) => line.startsWith('POST') && line.endsWith('/d1/database'))).toHaveLength(1);
  expect(attempt.current()).toEqual({ url: testUrl, token: cloud.state.worker?.token });
  expect(attempt.dependencies.revoke).toHaveBeenCalledTimes(2);
});

it('upgrades in place, preserving unread data and the existing connection token', async () => {
  const previous = { url: testUrl, token: 'current-worker-token' };
  cloud.state.database = { uuid: 'db-id', unread: ['uncollected'] };
  cloud.state.worker = { token: previous.token, databaseId: 'db-id' };
  const attempt = openSession(previous);
  await attempt.run({ kind: 'upgrade', current: previous }, attempt.session);
  expect(attempt.current()).toEqual(previous);
  expect(cloud.state.database.unread).toEqual(['uncollected']);
  expect(cloud.state.worker.token).toBe(previous.token);
});

it('updates, reconnects, and removes a service provisioned under the previous resource name', async () => {
  const previous = { url: previousTestUrl, token: 'current-worker-token' };
  const database = { uuid: 'db-id', unread: ['uncollected'] };
  cloud.state.deploymentName = 'foliole-feed-buffer';
  cloud.state.database = database;
  cloud.state.worker = { token: previous.token, databaseId: database.uuid };
  const attempt = openSession(previous);
  await attempt.run({ kind: 'upgrade', current: previous }, attempt.session);
  expect(attempt.current()).toEqual(previous);
  expect(cloud.state.database).toBe(database);

  await attempt.run({ kind: 'disconnect' }, attempt.session);
  await attempt.run({ kind: 'connect' }, attempt.session);
  expect(attempt.current()?.url).toBe(previousTestUrl);
  expect(cloud.state.database?.unread).toEqual(['uncollected']);

  await attempt.run({ kind: 'delete', url: previousTestUrl }, attempt.session);
  expect(cloud.state.worker).toBeNull();
  expect(cloud.state.database).toBeNull();
});

it('refuses to upgrade or delete resources in a different account', async () => {
  cloud.state.accounts = [{ id: 'other', name: 'Other' }];
  const previous = { url: testUrl, token: 'current-worker-token' };
  const attempt = openSession(previous);
  for (const operation of [{ kind: 'delete', url: testUrl }, { kind: 'upgrade', current: previous }] as const) {
    await expect(attempt.run(operation, attempt.session)).rejects.toMatchObject({ kind: 'different-account' });
  }
  expect(cloud.state.seen.every((line) => line.startsWith('GET'))).toBe(true);
  expect(attempt.current()).toEqual(previous);
  expect(attempt.dependencies.revoke).toHaveBeenCalledTimes(2);
});

it('does not rebind an existing connection to an empty database when its expected D1 is missing', async () => {
  const previous = { url: testUrl, token: 'current-worker-token' };
  cloud.state.worker = { token: previous.token, databaseId: 'previous-db-id' };
  const attempt = openSession(previous);
  await expect(attempt.run({ kind: 'upgrade', current: previous }, attempt.session)).rejects.toMatchObject({ kind: 'missing-database' });
  expect(cloud.state.worker.databaseId).toBe('previous-db-id');
  expect(cloud.state.database).toBeNull();
  expect(attempt.session.commit).not.toHaveBeenCalled();
  expect(attempt.dependencies.revoke).toHaveBeenCalledExactlyOnceWith(oauthToken);
});

it('ends authorization when the grant has no accessible accounts', async () => {
  cloud.state.accounts = [];
  const attempt = openSession();
  await expect(attempt.run({ kind: 'connect' }, attempt.session)).rejects.toMatchObject({ kind: 'no-accounts' });
  expect(attempt.session.chooseAccount).not.toHaveBeenCalled();
  expect(attempt.session.commit).not.toHaveBeenCalled();
  expect(attempt.dependencies.revoke).toHaveBeenCalledExactlyOnceWith(oauthToken);
});

it('keeps the connection after a partial cleanup and completes deletion when retried', async () => {
  const previous = { url: testUrl, token: 'current-worker-token' };
  cloud.state.database = { uuid: 'db-id', unread: ['uncollected'] };
  cloud.state.worker = { databaseId: 'db-id', token: previous.token };
  const attempt = openSession(previous);
  cloud.state.deleteDatabaseStatus = 503;
  const operation = { kind: 'delete', url: testUrl } as const;

  await expect(attempt.run(operation, attempt.session)).rejects.toMatchObject({ kind: 'unavailable' });
  expect(cloud.state.worker).toBeNull();
  expect(cloud.state.database?.unread).toEqual(['uncollected']);
  expect(attempt.current()).toEqual(previous);

  cloud.state.deleteDatabaseStatus = 404;
  await attempt.run(operation, attempt.session);
  expect(cloud.state.database).toBeNull();
  expect(attempt.current()).toBeNull();
  expect(attempt.dependencies.revoke).toHaveBeenCalledTimes(2);
});

it('disconnects locally without authorization or changes to either cloud resource', async () => {
  const previous = { url: testUrl, token: 'current-worker-token' };
  cloud.state.database = { uuid: 'db-id', unread: ['uncollected'] };
  cloud.state.worker = { databaseId: 'db-id', token: previous.token };
  const attempt = openSession(previous);
  await attempt.run({ kind: 'disconnect' }, attempt.session);
  expect(attempt.dependencies.authorize).not.toHaveBeenCalled();
  expect(cloud.state.seen).toEqual([]);
  expect(attempt.current()).toBeNull();
});

it('cancels while waiting for account selection and rejects a second operation during the session', async () => {
  cloud.state.accounts.push({ id: 'other', name: 'Other' });
  const attempt = openSession();
  let notifyPrompt: () => void = () => undefined;
  const prompted = new Promise<void>((resolve) => { notifyPrompt = resolve; });
  attempt.session.chooseAccount.mockImplementation(async (_accounts, signal) => {
    notifyPrompt();
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const running = attempt.run({ kind: 'connect' }, attempt.session);
  await prompted;
  await expect(attempt.run({ kind: 'disconnect' }, attempt.session)).rejects.toMatchObject({ kind: 'busy' });
  attempt.cancel();
  await expect(running).rejects.toMatchObject({ name: 'AbortError' });
  expect(attempt.session.commit).not.toHaveBeenCalled();
  expect(attempt.dependencies.revoke).toHaveBeenCalledExactlyOnceWith(oauthToken);
});

it('never saves a connection if all five edge responses speak an old protocol', async () => {
  cloud.state.edgeResponses = Array.from({ length: 5 }, () => ({ protocol: 1 }));
  const attempt = openSession();
  await expect(attempt.run({ kind: 'connect' }, attempt.session)).rejects.toMatchObject({ kind: 'verification' });
  expect(cloud.state.seen.filter((line) => line === 'GET /v1/status')).toHaveLength(5);
  expect(attempt.session.commit).not.toHaveBeenCalled();
  expect(attempt.dependencies.revoke).toHaveBeenCalledExactlyOnceWith(oauthToken);
});
