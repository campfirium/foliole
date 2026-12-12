import path from 'node:path';
import { digest } from './security-inputs.mjs';
import { readOwnerRecords, writeOwnerRecord } from './security-owner-files.mjs';
import { projectSecurityOwner } from './security-owner.mjs';
import { securityNotificationSignals } from './security-notification-signals.mjs';
import { readySecurityBatch, SECURITY_NOTIFICATION_GROUPS } from './security-notification-batches.mjs';
import { securityNotificationRoute } from './security-notification-routing.mjs';

const records = owner => readOwnerRecords(path.join(owner, 'notifications'))
  .sort((a, b) => a.sequence - b.sequence);

function planNotification(owner, workspace, now, options) {
  const history = records(owner);
  const signals = securityNotificationSignals(projectSecurityOwner(owner, now));
  for (const group of SECURITY_NOTIFICATION_GROUPS) {
    const batch = readySecurityBatch(owner, history, signals, group, now, options);
    if (!batch) continue;
    const record = notificationRecord(batch, history, now);
    writeOwnerRecord(path.join(owner, 'notifications'), record);
    history.push(record);
  }
}

function notificationRecord({ group, signals, changes, batchId }, history, now) {
  const sequence = (history.at(-1)?.sequence ?? 0) + 1;
  const id = digest(JSON.stringify({ group, batchId }));
  return { schemaVersion: 1, id, sequence, group, batchId,
    checkedAt: new Date(now).toISOString(), signals, changes };
}

// Records are durable facts only. Whoever handles scheduled events (T977 event-sweep) reads the urgent ones;
// nothing is delivered to another agent from here.
export function notifySecurityOwner(owner, workspace, options = {}) {
  planNotification(owner, workspace, options.now ?? Date.now(), options);
  return securityNotificationStatus(owner);
}

export function securityNotificationStatus(owner) {
  return records(owner).map(record => ({ id: record.id, sequence: record.sequence, group: record.group,
    route: securityNotificationRoute(record), changes: record.changes.length, checkedAt: record.checkedAt }));
}
