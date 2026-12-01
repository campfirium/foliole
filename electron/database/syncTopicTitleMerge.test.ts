// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { textBranch, textDevice } from './topicTextState.testSupport.js';

type Snapshot = NativeSyncNodeRecord['snapshot'];

const devices: ReturnType<typeof textDevice>[] = [];
afterEach(() => { for (const device of devices.splice(0)) device.sqlite.close(); });

const renamed = (title: string): Partial<Snapshot> => ({ title, is_title_manual: true });

function branch(id: string, body: string, minute: number, changed: Partial<Snapshot>, parent?: NativeSyncNodeRecord) {
  const record = textBranch(id, body, parent, `2026-10-07T00:${String(minute).padStart(2, '0')}:00.000Z`);
  record.snapshot = { ...record.snapshot, ...(parent ? parent.snapshot : { title: 'Body' }), content: body,
    updated_at: record.updated_at, text_selection: record.snapshot.text_selection!, ...changed };
  // A version that keeps its parent's body keeps its parent's text selection.
  if (parent && body === parent.body_text) record.snapshot.text_selection = parent.snapshot.text_selection!;
  return record;
}

/** Merges two heads on a device holding either one and returns the version both directions agree on. */
async function merged(left: NativeSyncNodeRecord, right: NativeSyncNodeRecord, base: NativeSyncNodeRecord) {
  const results = [];
  for (const [first, second] of [[left, right], [right, left]] as const) {
    const device = textDevice();
    devices.push(device);
    await device.receive([base]);
    await device.receive([first]);
    results.push(await device.receive([second]));
  }
  expect(results[1]!.version_id).toBe(results[0]!.version_id);
  return results[0]!;
}

it('keeps a manual title when the other side only changed the body', async () => {
  const base = branch('base', 'Body', 0, {});
  const rename = branch('rename', 'Body', 1, renamed('Mine'), base);
  const edited = branch('edited', 'Body\nedited', 2, {}, base);
  const result = await merged(rename, edited, base);
  expect(result.body_text).toBe('Body\nedited');
  expect(result.snapshot).toMatchObject(renamed('Mine'));
});

it('keeps a manual title when the other side re-derived the title from its body', async () => {
  const base = branch('base', 'Body', 0, {});
  const rename = branch('rename', 'Body', 1, renamed('Mine'), base);
  const edited = branch('edited', 'Other first line', 2, { title: 'Other first line' }, base);
  const result = await merged(rename, edited, base);
  expect(result.snapshot).toMatchObject(renamed('Mine'));
});

it('keeps following the winning body when both sides renamed differently', async () => {
  const base = branch('base', 'Body', 0, {});
  const withBody = branch('with-body', 'Body\nedited', 1, renamed('With body'), base);
  const only = branch('only', 'Body', 2, renamed('Only title'), base);
  const result = await merged(withBody, only, base);
  expect(result.body_text).toBe('Body\nedited');
  expect(result.snapshot).toMatchObject(renamed('With body'));
});

it('lets a derived title follow the winning body', async () => {
  const base = branch('base', 'Body', 0, {});
  const edited = branch('edited', 'New first line', 1, { title: 'New first line' }, base);
  const settings = branch('settings', 'Body', 2, { priority: 1 }, base);
  const result = await merged(edited, settings, base);
  expect(result.body_text).toBe('New first line');
  expect(result.snapshot).toMatchObject({ title: 'New first line', is_title_manual: false, priority: 1 });
});

it('keeps a rename when the other side only changed a setting', async () => {
  const base = branch('base', 'Body', 0, {});
  for (const [renameMinute, settingsMinute] of [[1, 2], [2, 1]] as const) {
    const rename = branch('rename', 'Body', renameMinute, renamed('Mine'), base);
    const settings = branch('settings', 'Body', settingsMinute, { priority: 1 }, base);
    const result = await merged(rename, settings, base);
    expect(result.snapshot).toMatchObject({ ...renamed('Mine'), priority: 1 });
  }
});

it('agrees on one version for three heads in either order', async () => {
  const base = branch('base', 'Body', 0, {});
  const rename = branch('rename', 'Body', 1, renamed('Mine'), base);
  const edited = branch('edited', 'Body\nedited', 2, {}, base);
  const settings = branch('settings', 'Body', 3, { priority: 1 }, base);
  const device = textDevice();
  devices.push(device);
  await device.receive([base]);
  await device.receive([rename]);
  const result = await device.receive([edited, settings]);
  expect(result.snapshot).toMatchObject({ ...renamed('Mine'), priority: 1 });
  const other = textDevice();
  devices.push(other);
  await other.receive([base]);
  await other.receive([rename]);
  expect((await other.receive([settings, edited])).version_id).toBe(result.version_id);
});
