import { setTimeout as delay } from 'node:timers/promises';

import { FEED_BUFFER_PROTOCOL, generateFeedBufferToken, parseFeedBufferStatus } from '../../lib/core/feed/feedBufferRules.js';

import { CloudflareApiError, cloudflareWorkerUrl, createCloudflareApi, type CloudflareAccount } from './cloudflareApi.js';
import { previousWorkerName } from './feedBufferAsset.js';
import type { FeedFetch } from './feedHttp.js';

interface Connection {
  url: string;
  token: string;
}

export type FeedBufferCloudOperation =
  | { kind: 'connect'; current?: Connection }
  | { kind: 'upgrade'; current: Connection }
  | { kind: 'delete'; url: string }
  | { kind: 'disconnect' };

export type FeedBufferCloudProgress = 'authorizing' | 'checking-account' | 'deploying' | 'verifying' | 'deleting';
type SubdomainIssue = 'subdomain-conflict' | 'workers-terms' | 'invalid-subdomain';

type DeployErrorKind = 'busy' | 'no-accounts' | 'invalid-account' | 'different-account' | 'missing-database' | 'verification';

export class FeedBufferCloudDeployError extends Error {
  constructor(readonly kind: DeployErrorKind) {
    super(`Feed cloud deployment: ${kind}`);
  }
}

interface CloudDeployDependencies {
  authorize(signal: AbortSignal): Promise<string>;
  revoke(token: string): Promise<void>;
  onRevocationFailure(): void;
  readWorker(): Promise<string>;
  fetch?: FeedFetch;
  wait?(milliseconds: number, signal: AbortSignal): Promise<unknown>;
}

export interface FeedBufferCloudSession {
  signal: AbortSignal;
  chooseAccount(accounts: CloudflareAccount[], signal: AbortSignal): Promise<string>;
  chooseSubdomain(prompt: { issue: SubdomainIssue | undefined; previous: string | undefined }, signal: AbortSignal): Promise<string>;
  progress(stage: FeedBufferCloudProgress): void;
  commit(connection: Connection | null): Promise<void>;
}

type AccountResourcesFor = (name?: string) => ReturnType<ReturnType<typeof createCloudflareApi>['resources']>;
type AccountResources = ReturnType<AccountResourcesFor>;

async function selectAccount(accounts: CloudflareAccount[], session: FeedBufferCloudSession) {
  const [first] = accounts;
  if (!first) throw new FeedBufferCloudDeployError('no-accounts');
  if (accounts.length === 1) return first.id;
  const selected = await session.chooseAccount(accounts, session.signal);
  if (!accounts.some(({ id }) => selected === id)) throw new FeedBufferCloudDeployError('invalid-account');
  return selected;
}

function isWorkersTermsError(error: unknown) {
  return error instanceof CloudflareApiError && error.kind === 'workers-terms';
}

async function createSubdomain(resources: AccountResources, session: FeedBufferCloudSession, issue?: SubdomainIssue) {
  let previous: string | undefined;
  for (;;) {
    session.signal.throwIfAborted();
    const subdomain = (await session.chooseSubdomain({ issue, previous }, session.signal)).trim().toLowerCase();
    previous = subdomain;
    try {
      cloudflareWorkerUrl(subdomain);
    } catch {
      issue = 'invalid-subdomain';
      continue;
    }
    try {
      return await resources.createSubdomain(subdomain);
    } catch (error) {
      if (error instanceof CloudflareApiError && (error.kind === 'subdomain-conflict' || error.kind === 'workers-terms')) {
        issue = error.kind;
      } else {
        throw error;
      }
    }
  }
}

async function getDeploySubdomain(resources: AccountResources, session: FeedBufferCloudSession) {
  let existing: string | null;
  try {
    existing = await resources.getSubdomain();
  } catch (error) {
    if (!isWorkersTermsError(error)) throw error;
    return createSubdomain(resources, session, 'workers-terms');
  }
  return existing ?? createSubdomain(resources, session);
}

async function verifyWorker(connection: Connection, dependencies: CloudDeployDependencies, signal: AbortSignal) {
  const fetchWorker = dependencies.fetch ?? fetch;
  const wait = dependencies.wait ?? ((ms, abortSignal) => delay(ms, undefined, { signal: abortSignal }));
  for (const backoff of [0, 1000, 2000, 4000, 6000]) {
    if (backoff) await wait(backoff, signal);
    signal.throwIfAborted();
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);
    try {
      const response = await fetchWorker(connection.url + '/v1/status', {
        headers: { accept: 'application/json', authorization: `Bearer ${connection.token}` },
        credentials: 'omit', redirect: 'error', signal: requestSignal
      });
      if (response.ok && parseFeedBufferStatus(await response.json())?.protocol === FEED_BUFFER_PROTOCOL) return;
      await response.body?.cancel().catch(() => undefined);
    } catch {
      signal.throwIfAborted();
    }
  }
  throw new FeedBufferCloudDeployError('verification');
}

function getConnectedResources(resourcesFor: AccountResourcesFor, subdomain: string, url: string | undefined) {
  if (url === cloudflareWorkerUrl(subdomain)) return { url, resources: resourcesFor() };
  if (url === cloudflareWorkerUrl(subdomain, previousWorkerName)) return { url, resources: resourcesFor(previousWorkerName) };
}

async function deleteCloudService(resourcesFor: AccountResourcesFor, url: string, session: FeedBufferCloudSession) {
  const subdomain = await resourcesFor().getSubdomain();
  const connected = subdomain ? getConnectedResources(resourcesFor, subdomain, url) : undefined;
  if (!connected) throw new FeedBufferCloudDeployError('different-account');
  session.progress('deleting');
  const { resources } = connected;
  const database = await resources.findDatabase();
  await resources.deleteWorker();
  if (database) await resources.deleteDatabase(database);
}

async function resolveDeployment(resourcesFor: AccountResourcesFor, subdomain: string, savedUrl: string | undefined) {
  const connected = getConnectedResources(resourcesFor, subdomain, savedUrl);
  const target = connected ?? { url: cloudflareWorkerUrl(subdomain), resources: resourcesFor() };
  const database = await target.resources.findDatabase();
  if (!connected && !database) {
    // Disconnect clears the saved address. Keep using an existing service with uncollected posts.
    const previous = resourcesFor(previousWorkerName);
    const previousDatabase = await previous.findDatabase();
    if (previousDatabase) {
      return { url: cloudflareWorkerUrl(subdomain, previousWorkerName), resources: previous, database: previousDatabase };
    }
  }
  return { ...target, database };
}

async function deployWorker(
  resourcesFor: AccountResourcesFor,
  operation: Extract<FeedBufferCloudOperation, { kind: 'connect' | 'upgrade' }>,
  dependencies: CloudDeployDependencies,
  session: FeedBufferCloudSession
) {
  const subdomain = operation.kind === 'upgrade'
    ? await resourcesFor().getSubdomain()
    : await getDeploySubdomain(resourcesFor(), session);
  if (!subdomain || (operation.kind === 'upgrade' && !getConnectedResources(resourcesFor, subdomain, operation.current.url))) {
    throw new FeedBufferCloudDeployError('different-account');
  }
  session.progress('deploying');
  const { url, resources, database: existingDatabase } = await resolveDeployment(resourcesFor, subdomain, operation.current?.url);
  if (!existingDatabase && url === operation.current?.url) throw new FeedBufferCloudDeployError('missing-database');
  const token = url === operation.current?.url ? operation.current.token : generateFeedBufferToken();
  const connection = { url, token };
  const source = await dependencies.readWorker();
  const database = existingDatabase ?? await resources.createDatabase();
  await resources.uploadWorker(source, database, token);
  await resources.enableWorker();
  await resources.setSchedules();
  session.progress('verifying');
  await verifyWorker(connection, dependencies, session.signal);
  return connection;
}

export function createFeedBufferCloudDeploy(dependencies: CloudDeployDependencies) {
  let running = false;

  return async function run(operation: FeedBufferCloudOperation, session: FeedBufferCloudSession) {
    if (running) throw new FeedBufferCloudDeployError('busy');
    running = true;
    let token: string | undefined;
    try {
      session.signal.throwIfAborted();
      let connection: Connection | null = null;
      if (operation.kind !== 'disconnect') {
        session.progress('authorizing');
        token = await dependencies.authorize(session.signal);
        session.progress('checking-account');
        const api = createCloudflareApi(token, session.signal, dependencies.fetch);
        const accountId = await selectAccount(await api.accounts(), session);
        const resourcesFor: AccountResourcesFor = (name) => api.resources(accountId, name);
        if (operation.kind === 'delete') {
          await deleteCloudService(resourcesFor, operation.url, session);
        } else {
          connection = await deployWorker(resourcesFor, operation, dependencies, session);
        }
      }
      session.signal.throwIfAborted();
      await session.commit(connection);
    } finally {
      try {
        if (token) await dependencies.revoke(token);
      } catch {
        dependencies.onRevocationFailure();
      } finally {
        running = false;
      }
    }
  };
}
