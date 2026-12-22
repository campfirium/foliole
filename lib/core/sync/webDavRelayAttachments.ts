import { z } from 'zod';

import { WEB_DAV_ATTACHMENT_MIB } from '../../platform/webDavRelayContract.js';

import { attachmentBlockResourceSchema } from './attachmentBlockReceiver.js';
import type { AttachmentBlockSource } from './attachmentBlockTransfer.js';
import { AttachmentVerificationPending } from './attachmentSourceVerification.js';
import type { DbPort } from './dbPort.js';
import type { FramedSyncFilePort } from './framedSyncFilePort.js';
import type { RequestSyncDatabaseHost } from './requestSyncObjectEndpoint.js';
import { prepareWebDavAttachment, WEB_DAV_ATTACHMENT_SUFFIX } from './webDavRelayAttachmentWire.js';
import { stageWebDavRelayPacket, webDavRelayPacketBytes, webDavRelayPacketDirectory,
  webDavRelayPacketSchema } from './webDavRelayBodyOutbox.js';
import type { WebDavRelayBodyScope } from './webDavRelayBodyScope.js';
import { recordRelayCollectionAttachment } from './webDavRelayCollections.js';
import { ensureWebDavCollection } from './webDavRelayCollections.js';
import { publishWebDavRelayAttachment, type WebDavRelayRequest } from './webDavRelayPublication.js';
import { resolveWebDavRelayRepairKeys } from './webDavRelayRepairAuthorization.js';
import { repairRequestSchema, type RepairRequest } from './webDavRelayRepairWire.js';

const ATTACHMENT_BATCH_SIZE = 64;
const pendingSchema = webDavRelayPacketSchema.pick({ name: true, chunks: true, bytes: true })
  .extend({ key: attachmentBlockResourceSchema.shape.storageKey, resourceBytes: attachmentBlockResourceSchema.shape.byteLength.optional(), repairId: z.string().optional() });
type Pending = ReturnType<typeof pendingSchema.parse>;

type Input = {
  host: RequestSyncDatabaseHost;
  files: FramedSyncFilePort;
  scope: WebDavRelayBodyScope;
  request: WebDavRelayRequest;
  groupKey: Uint8Array;
  signal?: AbortSignal | undefined;
  attachments: AttachmentBlockSource;
  lanConnected(): boolean;
  assertScope(): Promise<void>;
  progress: { published: number; retries: number };
};

const prefix = (scope: Pick<WebDavRelayBodyScope, 'key'>) => `${scope.key}:attachment:`;
const attachmentSlot = (scope: WebDavRelayBodyScope) => webDavRelayPacketDirectory(scope, 'attachment');
export const webDavRelayAttachmentOutboxKey = (scope: WebDavRelayBodyScope) => `${scope.key}:attachment-outbox`;

export async function hasWebDavRelayAttachmentsToSend(db: DbPort, scope: WebDavRelayBodyScope) {
  const [row] = await db.query<{ pending: number }>(`SELECT EXISTS (SELECT 1 FROM sync_group_metadata
    WHERE key = ? OR (key >= ? AND key < ? AND (value = 'pending' OR substr(value, 1, 1) = '{'))) AS pending`,
  [webDavRelayAttachmentOutboxKey(scope), prefix(scope), `${scope.key}:attachment;`]);
  return row?.pending === 1;
}

export async function enqueueWebDavRelayAttachments(db: DbPort, scope: WebDavRelayBodyScope, keys: readonly string[]) {
  if (!keys.length) return;
  await db.run(`INSERT OR IGNORE INTO sync_group_metadata (key, value, updated_at)
    SELECT ? || value, 'pending', ? FROM json_each(?)`, [prefix(scope), new Date().toISOString(), JSON.stringify(keys)]);
}

export async function markWebDavRelayAttachment(db: DbPort, scope: WebDavRelayBodyScope, key: string, state: 'done' | 'pending' | 'lan') {
  await db.run(`INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  [prefix(scope) + key, state, new Date().toISOString()]);
}

export async function recordWebDavRelayLanAttachment(db: DbPort, scope: Pick<WebDavRelayBodyScope, 'key'>, key: string) {
  await db.run(`INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, 'lan-covered', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    WHERE sync_group_metadata.value IN ('pending', 'lan')`, [prefix(scope) + key, new Date().toISOString()]);
}

export async function enqueueWebDavRelayAttachmentRepairs(db: DbPort, scope: WebDavRelayBodyScope, repair: RepairRequest) {
  if (scope.attachmentPolicy.mode === 'off') return;
  const keys = await resolveWebDavRelayRepairKeys(db, repair.demand);
  for (const key of keys) {
    const demand = repair.demand.filter(([hash]) => key.startsWith(hash));
    await db.run(`INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [prefix(scope) + key, JSON.stringify({ ...repair, demand }), new Date().toISOString()]);
  }
}

async function readRepair(input: Input, key: string) {
  const [row] = await input.host.readSnapshot(db => db.query<{ value: string }>(
    'SELECT value FROM sync_group_metadata WHERE key = ?', [prefix(input.scope) + key]), input.signal);
  return row?.value.startsWith('{') ? repairRequestSchema.parse(JSON.parse(row.value)) : undefined;
}

async function isAuthorizedRepair(input: Input, key: string, repair: RepairRequest) {
  return input.scope.attachmentPolicy.mode !== 'off' && (await input.host.readSnapshot(
    db => resolveWebDavRelayRepairKeys(db, repair.demand), input.signal)).includes(key);
}

export async function resumeWebDavRelayAttachment(input: Input) {
  const [row] = await input.host.readSnapshot(db => db.query<{ value: string }>(
    'SELECT value FROM sync_group_metadata WHERE key = ?', [webDavRelayAttachmentOutboxKey(input.scope)]), input.signal);
  if (!row) return true;
  if (input.lanConnected()) return false;
  input.progress.retries++;
  const pending = pendingSchema.parse(JSON.parse(row.value));
  if (!await input.files.read(`${attachmentSlot(input.scope)}/0`)) {
    // Staged before attachments had their own slot. Bodies are already sent, so the shared slot is free to clear.
    await input.assertScope();
    await discardStaged(input, pending.key);
    await input.files.remove(webDavRelayPacketDirectory(input.scope));
    return true;
  }
  const repair = await readRepair(input, pending.key);
  if (repair && (!await isAuthorizedRepair(input, pending.key, repair) || exceedsPolicy(input.scope, pending.resourceBytes))) {
    await discardStaged(input, pending.key, 'lan');
    return true;
  }
  if (repair?.replace && repair.id !== pending.repairId) {
    await input.assertScope();
    await discardStaged(input, pending.key);
    return true;
  }
  try { return await publish(input, pending, repair); }
  catch (error) {
    const conflict = repair && error instanceof Error && error.message === 'webdav_relay_destination_conflict';
    // Lowering the limit releases a file the server keeps refusing.
    const excluded = !conflict && exceedsPolicy(input.scope, pending.resourceBytes);
    if (!conflict && !excluded) throw error;
    await input.assertScope();
    await discardStaged(input, pending.key, excluded ? 'lan' : undefined);
    if (excluded) throw error;
    return true;
  }
}

function exceedsPolicy({ attachmentPolicy: policy }: WebDavRelayBodyScope, bytes: number | undefined) {
  return policy.mode === 'off' ||
    (policy.mode === 'limited' && bytes !== undefined && bytes > policy.max_mib * WEB_DAV_ATTACHMENT_MIB);
}

export async function publishWebDavRelayAttachments(input: Input, continueBatches = false) {
  const { host, scope } = input;
  if (scope.attachmentPolicy.mode === 'off') {
    await host.write(db => db.run(`UPDATE sync_group_metadata SET value = 'lan', updated_at = ?
      WHERE key >= ? AND key < ? AND (value = 'pending' OR substr(value, 1, 1) = '{')`,
    [new Date().toISOString(), prefix(scope), `${scope.key}:attachment;`]));
    return false;
  }
  const batchLimit = continueBatches ? 2 : 1;
  let advanced = false;
  for (let batch = 0; batch < batchLimit; batch++) {
    const { full, settled } = await publishAttachmentBatch(input);
    advanced ||= settled;
    if (!full) break;
  }
  return advanced;
}

async function publishAttachmentBatch(input: Input) {
  const { host, scope } = input;
  const keys = await readAttachmentBatch(input);
  let settled = false;
  for (const row of keys) {
    input.signal?.throwIfAborted();
    if (input.lanConnected()) return { full: false, settled };
    await input.assertScope();
    const key = attachmentBlockResourceSchema.shape.storageKey.parse(row.key.slice(prefix(scope).length));
    const repair = await readRepair(input, key);
    if (repair && !await isAuthorizedRepair(input, key, repair)) {
      await host.write(db => markWebDavRelayAttachment(db, scope, key, 'lan'));
    } else {
      const pending = await freeze(input, key, repair);
      if (pending === undefined) continue;
      if (pending && !await publish(input, pending, repair)) return { full: false, settled };
    }
    settled = true;
  }
  return { full: keys.length === ATTACHMENT_BATCH_SIZE, settled };
}

function readAttachmentBatch({ host, scope, signal }: Input) {
  const lower = prefix(scope);
  const upper = `${scope.key}:attachment;`;
  return host.readSnapshot(async db => {
    const batch = await db.query<{ key: string; ordinary: number }>(`SELECT key, value = 'pending' AS ordinary
      FROM sync_group_metadata WHERE key >= ? AND key < ? AND (value = 'pending' OR substr(value, 1, 1) = '{')
      ORDER BY updated_at, key LIMIT ?`, [lower, upper, ATTACHMENT_BATCH_SIZE]);
    if (batch.length < ATTACHMENT_BATCH_SIZE || batch.some(row => row.ordinary)) return batch;

    // Keep a repair slot while admitting normal sends even when repairs fill the queue head.
    const ordinary = await db.query<{ key: string }>(`SELECT key FROM sync_group_metadata
      WHERE key >= ? AND key < ? AND value = 'pending' ORDER BY updated_at, key LIMIT ?`,
    [lower, upper, ATTACHMENT_BATCH_SIZE - 1]);
    return [...ordinary, ...batch.slice(0, ATTACHMENT_BATCH_SIZE - ordinary.length)];
  }, signal);
}

async function freeze(input: Input, key: string, repair?: RepairRequest) {
  const { host, scope, signal } = input;
  let staging = false;
  try {
    const pending = await input.attachments.withFile(key, async file => {
      if (exceedsPolicy(scope, file.resource.byteLength)) return 'lan';
      const wire = await prepareWebDavAttachment(file, { context: scope.send, groupKey: input.groupKey, signal });
      staging = true;
      return { key, resourceBytes: file.resource.byteLength, ...(repair ? { repairId: repair.id } : {}), ...await stageWebDavRelayPacket(input.files, scope, wire, WEB_DAV_ATTACHMENT_SUFFIX, attachmentSlot(scope)) };
    }, { shouldYield: () => { signal?.throwIfAborted(); return input.lanConnected(); } });
    if (pending !== 'lan') await host.write(db => db.run('INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)',
      [webDavRelayAttachmentOutboxKey(scope), JSON.stringify(pending), new Date().toISOString()]));
    else await host.write(db => markWebDavRelayAttachment(db, scope, key, 'lan'));
    return pending === 'lan' ? null : pending;
  } catch (error) {
    if (!(error instanceof AttachmentVerificationPending) &&
        !(error instanceof Error && (error.message === 'attachment_source_missing' ||
          error.message === 'attachment_source_invalid' || error.message === 'attachment_source_truncated'))) throw error;
    if (staging) await input.files.remove(attachmentSlot(scope));
    // Defer the retry without replacing its repair request.
    await host.write(db => db.run(`UPDATE sync_group_metadata SET updated_at = ?
      WHERE key = ? AND (value = 'pending' OR substr(value, 1, 1) = '{')`,
    [new Date().toISOString(), prefix(scope) + key]));
    return undefined;
  }
}

async function publish(input: Input, pending: Pending, repair?: RepairRequest) {
  const { host, scope, files, request } = input;
  await input.assertScope();
  if (input.lanConnected()) return false;
  if (repair) await ensureWebDavCollection(request, scope.outgoing);
  const assertPublication = async () => {
    await input.assertScope();
    if (repair && !await isAuthorizedRepair(input, pending.key, repair)) throw new Error('webdav_relay_repair_authorization_changed');
  };
  await assertPublication();
  try {
    await publishWebDavRelayAttachment(request, new URL(pending.name, scope.outgoing),
      webDavRelayPacketBytes(files, scope, pending, attachmentSlot(scope)), assertPublication);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'webdav_relay_stage_failed:413') throw error;
    // The server will never take a file this large. Leave it to LAN, as for files over the user's own limit.
    await input.assertScope();
    await discardStaged(input, pending.key, 'lan');
    return true;
  }
  await input.assertScope();
  await host.write(db => db.transaction(async tx => {
    await markWebDavRelayAttachment(tx, scope, pending.key, 'done');
    await recordRelayCollectionAttachment(tx, scope.key, pending.key);
    await tx.run('DELETE FROM sync_group_metadata WHERE key = ?', [webDavRelayAttachmentOutboxKey(scope)]);
  }));
  input.progress.published++;
  await files.remove(attachmentSlot(scope));
  return true;
}

async function discardStaged(input: Input, key: string, state?: 'lan' | undefined) {
  const { host, scope, files } = input;
  await host.write(db => db.transaction(async tx => {
    if (state) await markWebDavRelayAttachment(tx, scope, key, state);
    await tx.run('DELETE FROM sync_group_metadata WHERE key = ?', [webDavRelayAttachmentOutboxKey(scope)]);
  }));
  await files.remove(attachmentSlot(scope));
}
