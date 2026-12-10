import { randomUUID } from 'node:crypto';

import { app, shell, type WebContents } from 'electron';

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import type {
  FeedBufferCloudAction, FeedBufferCloudProgressEvent, FeedBufferCloudResponse, FeedBufferCloudResult, FeedBufferSettingsView
} from '../../lib/platform/nativeFeedContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { readLibraryConnectionLifetime } from '../database/libraryConnectionLifetime.js';
import { IPC_FEED_BUFFER_DEPLOY_PROGRESS } from '../ipc/contracts.js';

import { CloudflareApiError } from './cloudflareApi.js';
import { CloudflareOAuthError, createCloudflareOAuth } from './cloudflareOAuth.js';
import { readFeedBufferWorker } from './feedBufferAsset.js';
import { createFeedBufferCloudDeploy, FeedBufferCloudDeployError, type FeedBufferCloudOperation } from './feedBufferCloudDeploy.js';
import { loadFeedBufferSettingsView, readFeedBufferCloudSetup, saveFeedBufferCloudSetup } from './feedBufferRuntime.js';
import { assertFeedEnabled, createFeedFetcherDeps, runFeedFetchExclusive, syncFeedBufferNow } from './feedRuntime.js';

type PromptEvent = Extract<FeedBufferCloudProgressEvent, { promptId: string }>;
const publicCloudflareOAuthClientId = '6b0b68371854653be7bf3cf4ebbfdf98';

interface Deployment {
  owner: WebContents;
  cancel: AbortController;
  done: Promise<FeedBufferCloudResult>;
  committedView?: FeedBufferSettingsView;
  respond?: (response: FeedBufferCloudResponse) => boolean;
}

let active: Deployment | undefined;

function actionFrom(value: unknown): FeedBufferCloudAction {
  if (value === 'connect' || value === 'upgrade' || value === 'disconnect' || value === 'delete') return value;
  throw new Error('Invalid Cloud Fetching action.');
}

function notify(session: Deployment, event: FeedBufferCloudProgressEvent) {
  if (!session.owner.isDestroyed()) session.owner.send(IPC_FEED_BUFFER_DEPLOY_PROGRESS, event);
}

function requestResponse<T extends string>(
  session: Deployment, event: PromptEvent, signal: AbortSignal, accept: (response: FeedBufferCloudResponse) => T | undefined
) {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted();
    const cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    session.respond = (response) => {
      const value = response.promptId === event.promptId ? accept(response) : undefined;
      if (value === undefined || signal.aborted) return false;
      signal.removeEventListener('abort', cancel);
      delete session.respond;
      resolve(value);
      return true;
    };
    notify(session, event);
  });
}

async function loadOperation(action: FeedBufferCloudAction, signal: AbortSignal): Promise<FeedBufferCloudOperation | null> {
  if (action === 'disconnect') return { kind: action };
  return runWithDatabaseConnectionOwner(() => {
    signal.throwIfAborted();
    if (action !== 'delete') assertFeedEnabled();
    const { settings, token } = readFeedBufferCloudSetup();
    const current = settings.url && token ? { url: settings.url, token } : undefined;
    if (action === 'connect') return { kind: action, ...(current ? { current } : {}) };
    if (!settings.managed || !settings.url) return null;
    if (action === 'delete') return { kind: action, url: settings.url };
    return current ? { kind: action, current } : null;
  });
}

function deploymentFailure(error: unknown) {
  return error instanceof CloudflareOAuthError || error instanceof CloudflareApiError || error instanceof FeedBufferCloudDeployError
    ? error.kind : 'unexpected';
}

async function execute(session: Deployment, action: FeedBufferCloudAction): Promise<FeedBufferCloudResult> {
  const signal = AbortSignal.any([session.cancel.signal, readLibraryConnectionLifetime().signal, AbortSignal.timeout(600_000)]);
  let revocationFailed = false;
  const onRevocationFailure = () => { revocationFailed = true; };
  try {
    const operation = await loadOperation(action, signal);
    if (!operation) return { status: 'failed', reason: 'connection-unavailable', revocationFailed };
    const { fetch } = createFeedFetcherDeps();
    const developmentClientId = app.isPackaged ? undefined : process.env.FOLIOLE_CLOUDFLARE_OAUTH_CLIENT_ID?.trim();
    const oauth = createCloudflareOAuth({
      clientId: developmentClientId || publicCloudflareOAuthClientId,
      openExternal: (url) => shell.openExternal(url),
      onRevocationFailure,
      fetch
    });
    const run = createFeedBufferCloudDeploy({ ...oauth, fetch, onRevocationFailure, readWorker: () => readFeedBufferWorker(app) });
    await run(operation, {
      signal,
      progress: (stage) => notify(session, { stage }),
      chooseAccount: (accounts, abortSignal) => requestResponse(
        session, { stage: 'needs-account', promptId: randomUUID(), accounts }, abortSignal,
        (response) => response.kind === 'account' && accounts.some(({ id }) => id === response.accountId)
          ? response.accountId : undefined
      ),
      chooseSubdomain: ({ issue, previous }, abortSignal) => requestResponse(
        session, { stage: 'needs-subdomain', promptId: randomUUID(), ...(issue ? { issue } : {}),
          ...(previous === undefined ? {} : { previous }) }, abortSignal,
        (response) => response.kind === 'subdomain' ? response.subdomain : undefined
      ),
      commit: (connection) => runFeedFetchExclusive(() => runWithDatabaseConnectionOwner(() => {
        signal.throwIfAborted();
        saveFeedBufferCloudSetup(connection);
        session.committedView = loadFeedBufferSettingsView();
      }))
    });
    if (!signal.aborted && (operation.kind === 'connect' || operation.kind === 'upgrade')) {
      notify(session, { stage: 'collecting' });
      await syncFeedBufferNow(signal);
    }
    const view = await runWithDatabaseConnectionOwner(() => {
      signal.throwIfAborted();
      return loadFeedBufferSettingsView();
    });
    return { status: 'completed', view, revocationFailed };
  } catch (error) {
    if (session.committedView && signal.aborted) return { status: 'completed', view: session.committedView, revocationFailed };
    if (signal.aborted && !revocationFailed && signal.reason?.name !== 'TimeoutError') return { status: 'cancelled' };
    const reason = signal.reason?.name === 'TimeoutError' ? 'oauth-timeout' : deploymentFailure(error);
    return { status: 'failed', reason, revocationFailed };
  }
}

function start(owner: WebContents, action: FeedBufferCloudAction): Promise<FeedBufferCloudResult> {
  if (active) return Promise.resolve({ status: 'failed', reason: 'busy', revocationFailed: false });
  const cancel = new AbortController();
  const onDestroyed = () => cancel.abort();
  owner.once('destroyed', onDestroyed);
  const done = Promise.resolve().then(() => execute(session, action)).finally(() => {
    owner.removeListener('destroyed', onDestroyed);
    active = undefined;
  });
  const session: Deployment = { owner, cancel, done };
  active = session;
  return done;
}

export function hasActiveFeedBufferCloudDeploy() {
  return active !== undefined;
}

export function stopFeedBufferCloudDeploy() {
  active?.cancel.abort();
  return active?.done;
}

export function handleFeedBufferCloudCommand(command: string, args: Record<string, unknown>, owner?: WebContents) {
  if (!owner || owner.isDestroyed()) throw new Error('Cloud Fetching requires an active desktop window.');
  if (command === NATIVE_COMMANDS.startFeedBufferCloudDeploy) return start(owner, actionFrom(args.action));
  if (active?.owner !== owner) return false;
  if (command === NATIVE_COMMANDS.cancelFeedBufferCloudDeploy) {
    if (active.committedView) return false;
    active.cancel.abort();
    return true;
  }
  const { kind, promptId, accountId, subdomain } = args;
  if (typeof promptId !== 'string') return false;
  if (kind === 'account' && typeof accountId === 'string') return active.respond?.({ kind, promptId, accountId }) ?? false;
  if (kind === 'subdomain' && typeof subdomain === 'string' && subdomain.length <= 128) {
    return active.respond?.({ kind, promptId, subdomain }) ?? false;
  }
  return false;
}
