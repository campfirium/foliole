import { randomUUID } from 'node:crypto';

import { clipboard } from 'electron';

import type {
  ReadwiseHostApiConnection,
  ReadwiseHostSettings
} from '../../lib/core/import/readwiseHostSettings.js';
import type {
  NativeReadwiseApiConnectionResult,
  NativeReadwiseConnectionIntent
} from '../../lib/platform/nativeReadwiseApiConnectionContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadReadwiseHostAssignment } from '../database/readwiseHostAssignment.js';
import {
  createReadwiseRemoteSource,
  loadReadwiseRemoteSource,
  saveReadwiseConnectionState
} from '../database/readwiseRemoteIdentity.js';
import { loadReadwiseSourceModeState } from '../database/readwiseSourceMode.js';
import { ensureSecureStorageBackend } from '../security/secureStorageBackend.js';

import {
  loadStoredReadwiseHostSettings,
  toPublicReadwiseApiConnection
} from './readwiseApiConnectionState.js';
import {
  deleteReadwiseApiSecret,
  readReadwiseApiSecret,
  writeReadwiseApiSecret
} from './readwiseApiSecret.js';
import { cancelReadwiseOriginalEpubDownloads } from './readwiseOriginalEpubDisconnect.js';
import { invalidateIncompleteReadwiseSourceCutover } from './readwiseSourceCutoverReset.js';
import { cancelReadwiseSourceOperations } from './readwiseSourceOperationLock.js';

const READWISE_AUTH_URL = 'https://readwise.io/api/v2/auth/';

interface ConnectionDependencies {
  fetchImpl?: typeof fetch;
  readClipboard?: () => string;
}

function result(status: NativeReadwiseApiConnectionResult['status'], retryAfterSeconds?: number) {
  return {
    connection: toPublicReadwiseApiConnection(),
    ...(retryAfterSeconds === undefined ? {} : { retry_after_seconds: retryAfterSeconds }),
    status
  } satisfies NativeReadwiseApiConnectionResult;
}

function saveConnection(
  apiConnection: ReadwiseHostApiConnection,
  remoteSource?: ReturnType<typeof createReadwiseRemoteSource>
) {
  const updatedAt = new Date().toISOString();
  saveReadwiseConnectionState(apiConnection, remoteSource, updatedAt);
}

export function saveReconnectRequired(settings: ReadwiseHostSettings) {
  saveConnection({
    ...settings.apiConnection,
    state: 'reconnect_required'
  });
}

function retryAfterSeconds(response: Response) {
  const parsed = Number(response.headers.get('retry-after'));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.ceil(parsed) : undefined;
}

async function authenticate(token: string, fetchImpl: typeof fetch) {
  return fetchImpl(READWISE_AUTH_URL, {
    headers: { Authorization: `Token ${token}` },
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000)
  });
}

export function loadReadwiseApiConnection() {
  return toPublicReadwiseApiConnection();
}

/** The connect command runs outside the database owner, so each of its database steps waits its turn. */
function resultWhenFree(status: NativeReadwiseApiConnectionResult['status'], retryAfter?: number) {
  return runWithDatabaseConnectionOwner(() => result(status, retryAfter));
}

function canPrepareLocalConnection() {
  const assignment = loadReadwiseHostAssignment();
  return assignment.is_active || assignment.legacy_unassigned || Boolean(loadReadwiseRemoteSource());
}

export async function connectReadwiseApiFromClipboard(
  dependencies: ConnectionDependencies = {},
  connectionIntent: NativeReadwiseConnectionIntent = 'normal'
): Promise<NativeReadwiseApiConnectionResult> {
  const start = await runWithDatabaseConnectionOwner(() => {
    if (!canPrepareLocalConnection()) return { blocked: result('not_active_host') };
    const settings = loadStoredReadwiseHostSettings();
    if (loadReadwiseSourceModeState().mode !== 'api' && connectionIntent !== 'migration') {
      return { blocked: result('source_mode_mismatch') };
    }
    return { settings };
  });
  if ('blocked' in start) return start.blocked;
  const { settings } = start;
  try {
    ensureSecureStorageBackend('Readwise API token');
  } catch {
    return resultWhenFree('secure_storage_unavailable');
  }
  const clipboardValue = await Promise.resolve(
    (dependencies.readClipboard ?? (() => clipboard.readText()))()
  );
  const token = clipboardValue.trim();
  if (!token) return resultWhenFree('token_missing');
  let response: Response;
  try {
    response = await authenticate(token, dependencies.fetchImpl ?? fetch);
  } catch {
    return resultWhenFree('connection_failed');
  }
  if (response.status === 401 || response.status === 403) {
    await runWithDatabaseConnectionOwner(() => saveReconnectRequired(settings));
    return resultWhenFree('reconnect_required');
  }
  if (response.status === 429) return resultWhenFree('rate_limited', retryAfterSeconds(response));
  if (response.status !== 204) return resultWhenFree('connection_failed');
  return runWithDatabaseConnectionOwner(() => storeConnection(settings, token));
}

function storeConnection(settings: ReadwiseHostSettings, token: string) {
  const remoteSource = loadReadwiseRemoteSource() ? undefined : createReadwiseRemoteSource();
  const secretRef = settings.apiConnection.secretRef ?? `readwise-api-${randomUUID()}.bin`;
  let previousToken: string;
  try {
    previousToken = settings.apiConnection.secretRef
      ? readReadwiseApiSecret(settings.apiConnection.secretRef) : '';
  } catch {
    return result('secure_storage_unavailable');
  }
  writeReadwiseApiSecret(secretRef, token);
  try {
    const verifiedAt = new Date().toISOString();
    saveConnection({ secretRef, state: 'connected', verifiedAt }, remoteSource);
    if (previousToken && previousToken !== token) {
      onReadwiseTokenChanged(remoteSource ?? loadReadwiseRemoteSource());
    }
  } catch (error) {
    if (previousToken) writeReadwiseApiSecret(secretRef, previousToken);
    else deleteReadwiseApiSecret(secretRef);
    throw error;
  }
  return result('connected');
}

function onReadwiseTokenChanged(source: ReturnType<typeof loadReadwiseRemoteSource>) {
  if (source) {
    invalidateIncompleteReadwiseSourceCutover({
      connectionRef: source.connectionRef,
      sourceHost: loadReadwiseHostAssignment().current_host_name
    });
  }
  cancelReadwiseSourceOperations();
}

export function disconnectReadwiseApi(): NativeReadwiseApiConnectionResult {
  const settings = loadStoredReadwiseHostSettings();
  const secretRef = settings.apiConnection.secretRef;
  let previousToken: string;
  try {
    ensureSecureStorageBackend('Readwise API token');
    previousToken = secretRef ? readReadwiseApiSecret(secretRef) : '';
  } catch {
    return result('secure_storage_unavailable');
  }
  if (secretRef) deleteReadwiseApiSecret(secretRef);
  try {
    saveConnection({ secretRef: null, state: 'disconnected', verifiedAt: null });
  } catch (error) {
    if (secretRef && previousToken) writeReadwiseApiSecret(secretRef, previousToken);
    throw error;
  }
  cancelReadwiseSourceOperations();
  cancelReadwiseOriginalEpubDownloads();
  return result('disconnected');
}
