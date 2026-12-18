// @vitest-environment node
import { afterEach, expect, it } from 'vitest';

import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { textBranch, textDevice } from './topicTextState.testSupport.js';

type Snapshot = NativeSyncNodeRecord['snapshot'];

const devices: ReturnType<typeof textDevice>[] = [];
afterEach(() => { for (const device of devices.splice(0)) device.sqlite.close(); });

const anchor = (from: number) => JSON.stringify({ id: 'a', kind: 'highlight',
  locator: { from, to: from + 4, originalText: 'Body' } });
const BASE: Partial<Snapshot> = { anchor_link: anchor(0), anchor_resolution_status: 'resolved',
  anchor_source_version_id: 'parent-1' };
const MOVED: Partial<Snapshot> = { anchor_link: anchor(6), anchor_source_version_id: 'parent-2' };

function branch(id: string, body: string, minute: number, changed: Partial<Snapshot>, parent?: NativeSyncNodeRecord) {
  const record = textBranch(id, body, parent, `2026-10-07T00:${String(minute).padStart(2, '0')}:00.000Z`);
  const selection = record.snapshot.text_selection;
  record.snapshot = { ...record.snapshot, ...(parent ? parent.snapshot : BASE), content: body,
    updated_at: record.updated_at, ...(selection ? { text_selection: selection } : {}), ...changed };
  // A version that keeps its parent's body keeps its parent's text selection.
  const kept = parent?.snapshot.text_selection;
  if (kept && body === parent.body_text) record.snapshot.text_selection = kept;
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

it('keeps a moved anchor with its check when the other side only changed the body', async () => {
  const base = branch('base', 'Body', 0, {});
  const moved = branch('moved', 'Body', 1, MOVED, base);
  const edited = branch('edited', 'Body\nedited', 2, {}, base);
  const result = await merged(moved, edited, base);
  expect(result.body_text).toBe('Body\nedited');
  expect(result.snapshot).toMatchObject({ anchor_link: anchor(6), anchor_source_version_id: 'parent-2' });
});

it('takes the whole anchor of the later side when both moved it', async () => {
  const base = branch('base', 'Body', 0, {});
  const earlier = branch('earlier', 'Body\nedited', 1, MOVED, base);
  const later = branch('later', 'Body', 2, { anchor_link: anchor(9), anchor_source_version_id: 'parent-3' }, base);
  const result = await merged(earlier, later, base);
  expect(result.snapshot).toMatchObject({ anchor_link: anchor(9), anchor_source_version_id: 'parent-3' });
});

it('keeps settings changed on the side whose body loses', async () => {
  const base = branch('base', 'Body', 0, {});
  const settings = branch('settings', 'Body', 1, { priority: 1, enforce_priority: true, desired_retention: 0.85 }, base);
  const edited = branch('edited', 'Body\nedited', 2, { shelved_at: '2026-10-07T00:02:00.000Z' }, base);
  const result = await merged(settings, edited, base);
  expect(result.snapshot).toMatchObject({ priority: 1, enforce_priority: true, desired_retention: 0.85,
    shelved_at: '2026-10-07T00:02:00.000Z' });
});

it('keeps leading YAML edited on one side while the other side edits the body, in both arrival orders', async () => {
  const block = '---\ntitle: edited\n---\n';
  const base = branch('base', 'Body', 0, { frontmatter: '---\ntitle: base\n---\n' });
  const properties = branch('properties', 'Body', 1, { frontmatter: block }, base);
  const edited = branch('edited', 'Body\nedited', 2, {}, base);
  const result = await merged(properties, edited, base);
  expect(result.body_text).toBe('Body\nedited');
  expect(result.snapshot.frontmatter).toBe(block);
});

it('removes the leading YAML when only one side removed it', async () => {
  const base = branch('base', 'Body', 0, { frontmatter: '---\ntitle: base\n---\n' });
  const removed = branch('removed', 'Body', 1, { frontmatter: undefined as never }, base);
  const edited = branch('edited', 'Body\nedited', 2, {}, base);
  const result = await merged(removed, edited, base);
  expect(result.snapshot).not.toHaveProperty('frontmatter');
});
