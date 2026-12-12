// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { afterEach, expect, it } from 'vitest';
import { importSecurityObservation } from './security-owner.mjs';
import { notifySecurityMonitor } from './security-monitor-notifications.mjs';
import { notificationObservation } from './security-notification-fixture.mjs';
import { notifySecurityOwner, securityNotificationStatus } from './security-notifications.mjs';
import { readOwnerRecords } from './security-owner-files.mjs';

const roots = [];
const now = Date.now();
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function setup() {
  const base = path.resolve('.tmp/artifacts/T674/notification-tests');
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(path.join(base, 'run-'));
  roots.push(root);
  return { owner: path.join(root, 'owner'), now, batchQuietMs: 0 };
}
function fault(owner, status = 'error', offset = 0) {
  importSecurityObservation(owner, notificationObservation(now + offset,
    { id: offset + 1, status: status === 'error' ? 'findings' : 'clean' }));
}
function child(code, args) {
  return execFileSync(process.execPath, ['--input-type=module', '-e', code, ...args],
    { encoding: 'utf8', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
}
const notifyChild = "import { notifySecurityOwner } from './scripts/security/security-notifications.mjs'; notifySecurityOwner(process.argv[1], process.cwd());";

it('records each episode durably, stays quiet on repeats and resumes in a separate process', () => {
  const options = setup();
  fault(options.owner);
  const [first] = notifySecurityOwner(options.owner, process.cwd(), options);
  expect(first.route).toBe('urgent-investigation');
  expect(first.changes).toBe(1);
  child(notifyChild, [options.owner]);
  expect(securityNotificationStatus(options.owner)).toHaveLength(1);
  fault(options.owner, 'clean', 1000);
  notifySecurityOwner(options.owner, process.cwd(), options);
  fault(options.owner, 'error', 2000);
  notifySecurityOwner(options.owner, process.cwd(), options);
  const history = readOwnerRecords(path.join(options.owner, 'notifications')).sort((a, b) => a.sequence - b.sequence);
  expect(history.map(record => record.changes[0].state)).toEqual(['actionable', 'recovered', 'actionable']);
  expect(securityNotificationStatus(options.owner).map(row => row.route))
    .toEqual(['urgent-investigation', 'centralized-check', 'urgent-investigation']);
});

it('delivers finding version changes and source failure/recovery through continuous durable owner state', () => {
  const options = setup();
  const observe = (offset, input) => {
    importSecurityObservation(options.owner, notificationObservation(now + offset, input));
    return notifySecurityOwner(options.owner, process.cwd(), { ...options, now: now + offset });
  };
  expect(observe(0, {})).toHaveLength(1);
  expect(observe(1000, { id: 2 })).toHaveLength(1);
  expect(observe(2000, { id: 3, version: '1.1.0' })).toHaveLength(2);
  expect(observe(3000, { id: 4, status: 'error' })).toHaveLength(3);
  expect(observe(4000, { id: 5, status: 'clean' })).toHaveLength(4);
  const history = readOwnerRecords(path.join(options.owner, 'notifications')).sort((a, b) => a.sequence - b.sequence);
  expect(history[2].signals[Object.keys(history[2].signals).find(key => key.startsWith('finding:'))].versions).toEqual(['1.1.0']);
  expect(history[3].changes.some(change => change.state === 'recovered' && change.key.startsWith('finding:'))).toBe(true);
  expect(history[3].changes.some(change => change.state === 'recovered' && change.key.startsWith('source:'))).toBe(true);
  expect(Object.keys(history[3].signals)).toEqual([]);
});

it('routes existing monitor errors and recovery without needing a repository commit', () => {
  const options = setup();
  const workspace = path.join(options.owner, 'workspace');
  const errors = [{ source: 'github-alerts', detail: 'list', message: 'permission denied' }];
  expect(notifySecurityMonitor(workspace, errors, options)).toHaveLength(1);
  expect(notifySecurityMonitor(workspace, errors, options)).toHaveLength(1);
  expect(notifySecurityMonitor(workspace, [], { ...options, now: now + 1000 })).toHaveLength(2);
  expect(notifySecurityMonitor(workspace, errors, { ...options, now: now + 2000 })).toHaveLength(3);
});
