import { expect, it } from 'vitest';

import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';

import { FRONTMATTER_MIGRATION_MAX_BYTES, planFrontmatterMigration } from './frontmatterMigrationPlan.js';

const TIME = '2026-12-01T00:00:00.000Z';

function record(id: string, body: string | null, extra: Partial<NativeSyncNodeRecord['snapshot']> = {}): NativeSyncNodeRecord {
  return { ancestor_version_ids: [], body_text: body, content_hash: `hash-${id}`, host_name: 'host', object_id: id,
    object_type: 'node', parent_version_id: null, version_id: `v-${id}`, version_created_at: TIME, updated_at: TIME,
    snapshot: { anchor_link: null, attachments: [], body_blob_hash: 'x', content: '', created_at: TIME, deleted_at: null,
      desired_retention: null, hide_title_heading: false, id, image_regions: null, is_title_manual: false, kind: 'topic',
      opening_text: null, parent_id: null, position: 0, priority: null, reveal: null, title: id, updated_at: TIME,
      virtual_filter: null, ...extra } };
}

const anchor = (from: number, to: number, text: string) =>
  JSON.stringify({ id: 'a', kind: 'highlight', locator: { from, to, originalText: text } });

function child(parentBody: string, parent: NativeSyncNodeRecord, text: string, id = 'child') {
  const from = parentBody.indexOf(text);
  return record(id, text, { parent_id: parent.object_id, anchor_link: anchor(from, from + text.length, text),
    anchor_resolution_status: 'resolved', anchor_source_version_id: parent.version_id });
}

const YAML = '---\ntitle: x\n---\n';

it('moves the YAML block into the field and keeps every child anchor on the same text', () => {
  const body = `${YAML}\nFirst paragraph with a highlight inside.`;
  const parent = record('parent', body);
  const kid = child(body, parent, 'highlight');
  const plan = planFrontmatterMigration([kid, parent]);
  expect(plan.skipped).toEqual([]);
  const [newKid, newParent] = plan.migrated;
  expect(newParent!.record.snapshot.frontmatter).toBe(YAML);
  expect(newParent!.record.body_text).toBe('\nFirst paragraph with a highlight inside.');
  expect(`${newParent!.record.snapshot.frontmatter}${newParent!.record.body_text}`).toBe(body);
  const moved = JSON.parse(newKid!.record.snapshot.anchor_link!) as { locator: { from: number; to: number } };
  expect(newParent!.record.body_text!.slice(moved.locator.from, moved.locator.to)).toBe('highlight');
  expect(newKid!.record.snapshot.anchor_source_version_id).toBe(newParent!.record.version_id);
});

it('derives identical versions from identical input, in any order and from a restored form', () => {
  const body = `${YAML}\nA highlight here.`;
  const parent = record('parent', body);
  const kid = child(body, parent, 'highlight');
  const first = planFrontmatterMigration([parent, kid]);
  const second = planFrontmatterMigration([kid, parent]);
  expect(second).toEqual(first);
  const restored = { ...parent, snapshot: { ...parent.snapshot, position: undefined, body_blob_hash: null, content: undefined } };
  const third = planFrontmatterMigration([kid, restored as unknown as NativeSyncNodeRecord]);
  expect(third.migrated.map(step => step.record.version_id)).toEqual(first.migrated.map(step => step.record.version_id));
});

it('keeps the original bytes of CRLF, spaced delimiters and an empty block', () => {
  for (const source of ['---\r\na: 1\r\n---\r\nBody', ' --- \na: 1\n---  \nBody', '---\n---\nBody', '---\na: 1\n---']) {
    const [step] = planFrontmatterMigration([record('n', source)]).migrated;
    expect(`${step!.record.snapshot.frontmatter}${step!.record.body_text}`).toBe(source);
  }
});

it('leaves nodes without a block, with a field already, or without a local body untouched', () => {
  const plain = record('plain', 'No yaml');
  const done = record('done', `${YAML}Body`, { frontmatter: YAML });
  const missing = record('missing', null);
  const plan = planFrontmatterMigration([plain, done, missing]);
  expect(plan.migrated).toEqual([]);
  expect(plan.skipped).toEqual([{ nodeId: 'done', reason: 'already_split' }, { nodeId: 'missing', reason: 'body_missing' }]);
});

it('unlocates a highlight that reaches into the block and still moves the block out', () => {
  const body = `${YAML}Body highlight`;
  const parent = record('parent', body);
  const inside = record('inside', 'title', { parent_id: 'parent', anchor_link: anchor(4, 9, 'title'),
    anchor_resolution_status: 'resolved', anchor_source_version_id: parent.version_id });
  const plan = planFrontmatterMigration([parent, inside]);
  expect(plan.skipped).toEqual([]);
  const [card, moved] = plan.migrated;
  expect(moved!.frontmatter).toBe(YAML);
  expect(card!.record.snapshot).toMatchObject({ anchor_link: JSON.stringify({ id: 'a', kind: 'highlight' }),
    anchor_resolution_status: 'unmapped_missing', anchor_source_version_id: moved!.record.version_id });
});

it('skips the whole parent and child unit when a child body is missing', () => {
  const body = `${YAML}Body highlight`;
  const parent = record('parent', body);
  const bodiless = { ...child(body, parent, 'highlight'), body_text: null };
  expect(planFrontmatterMigration([parent, bodiless]).skipped).toEqual([
    { nodeId: 'parent', reason: 'child_body_missing' }, { nodeId: 'child', reason: 'body_missing' }]);
});

it('does not touch foreign anchor offsets or a check made against another parent version', () => {
  const body = `${YAML}Body highlight`;
  const parent = record('parent', body);
  const pdf = record('pdf', 'x', { parent_id: 'parent', anchor_link: JSON.stringify({ id: 'p', kind: 'highlight',
    locator: { attachmentId: 'a', page: 1, from: 100, to: 110, originalText: 'x' } }) });
  const stale = child(body, parent, 'highlight', 'stale');
  stale.snapshot.anchor_source_version_id = 'v-older';
  const plan = planFrontmatterMigration([parent, pdf, stale]);
  expect(plan.migrated.map(step => step.nodeId)).toEqual(['parent', 'stale']);
  expect(plan.migrated[1]!.record.snapshot.anchor_source_version_id).toBe('v-older');
});

it('shifts every range of a multi-range anchor and chains through a node that is both child and parent', () => {
  const rootBody = `${YAML}alpha beta gamma`;
  const root = record('root', rootBody);
  const middleBody = `${YAML}one two`;
  const middle = { ...record('middle', middleBody, { parent_id: 'root', anchor_resolution_status: 'resolved',
    anchor_source_version_id: root.version_id, anchor_link: JSON.stringify({ id: 'm', kind: 'highlight', locator: { ranges: [
      { from: rootBody.indexOf('alpha'), to: rootBody.indexOf('alpha') + 5, originalText: 'alpha' },
      { from: rootBody.indexOf('gamma'), to: rootBody.indexOf('gamma') + 5, originalText: 'gamma' }] } }) }) };
  const leaf = child(middleBody, middle, 'two', 'leaf');
  const plan = planFrontmatterMigration([root, middle, leaf]);
  const steps = new Map(plan.migrated.map(step => [step.nodeId, step]));
  const ranges = (JSON.parse(steps.get('middle')!.record.snapshot.anchor_link!) as
    { locator: { ranges: Array<{ from: number; to: number }> } }).locator.ranges;
  expect(ranges.map(r => steps.get('root')!.record.body_text!.slice(r.from, r.to))).toEqual(['alpha', 'gamma']);
  expect(steps.get('middle')!.record.snapshot.anchor_source_version_id).toBe(steps.get('root')!.record.version_id);
  expect(steps.get('middle')!.record.snapshot.frontmatter).toBe(YAML);
  expect(steps.get('leaf')!.record.snapshot.anchor_source_version_id).toBe(steps.get('middle')!.record.version_id);
});

it('leaves a block above the byte limit in the body', () => {
  const big = `---\n${'k: v\n'.repeat(FRONTMATTER_MIGRATION_MAX_BYTES / 5)}---\nBody`;
  expect(planFrontmatterMigration([record('big', big)])).toEqual({ migrated: [], skipped: [{ nodeId: 'big', reason: 'too_large' }] });
});
