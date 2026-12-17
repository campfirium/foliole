import { expect, it } from 'vitest';

import {
  buildRemoteNodeUpdate,
  buildRemoteNodeUpsert,
  buildRemoteNodeVersionUpsert
} from '../../lib/core/sync/syncNodeApplyStatements.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

function createNodeRecord(overrides: Partial<NativeSyncNodeRecord> = {}): NativeSyncNodeRecord {
  return {
    ancestor_version_ids: ['desktop#0'],
    content_hash: 'hash-1',
    host_name: 'phone',
    object_id: 'node-1',
    object_type: 'node',
    parent_version_id: 'desktop#0',
    snapshot: {
      anchor_link: null,
      attachments: [],
      content: 'remote body',
      created_at: '2026-04-21T10:00:00.000Z',
      deleted_at: null,
      desired_retention: 0.8,
      enable_short_term: true,
      sequential_reading_enabled: false,
      manual_child_order: null,
      hide_title_heading: true,
      id: 'node-1',
      image_regions: null,
      image_sources: null,
      import_content_fingerprint: 'content-a',
      import_source_fingerprint: 'source-a',
      is_title_manual: true,
      kind: 'item',
      opening_text: 'remote opening',
      parent_id: null,
      priority: 2,
      reveal: 'answer',
      title: 'Remote Node',
      updated_at: '2026-04-21T11:00:00.000Z',
      virtual_filter: null
    },
    updated_at: '2026-04-21T11:00:00.000Z',
    version_created_at: '2026-04-21T11:00:00.000Z',
    version_id: 'phone#1',
    ...overrides
  };
}

it('builds the canonical remote node upsert params', () => {
  const statement = buildRemoteNodeUpsert(createNodeRecord(), 'body-hash');

  expect(statement.sql).toContain('INSERT INTO nodes');
  expect(statement.params).toEqual([
    'node-1',
    null,
    'item',
    2,
    null,
    null,
    0.8,
    1,
    0,
    null,
    null,
    'Remote Node',
    1,
    1,
    'remote body',
    'body-hash',
    'remote opening',
    null,
    'answer',
    null,
    null,
    null,
    null,
    null,
    '[]',
    'source-a',
    'content-a',
    'phone#1',
    'phone',
    0,
    '2026-04-21T10:00:00.000Z',
    '2026-04-21T11:00:00.000Z',
    null
  ]);
});

it('keeps priority enforcement only for folder snapshots', () => {
  const enforced = (kind: 'folder' | 'item') => buildRemoteNodeUpsert(createNodeRecord({
    snapshot: { ...createNodeRecord().snapshot, kind, enforce_priority: true }
  }), 'body-hash').params[4];

  expect(enforced('folder')).toBe(1);
  expect(enforced('item')).toBeNull();
});

it('normalizes incomplete remote provenance to a double null', () => {
  const record = createNodeRecord({
    snapshot: {
      ...createNodeRecord().snapshot,
      import_content_fingerprint: null,
      import_source_fingerprint: 'source-a'
    }
  });

  expect(buildRemoteNodeUpsert(record, 'body-hash').params.slice(25, 27)).toEqual([null, null]);
});

it('builds an explicit update for an existing remote node', () => {
  const statement = buildRemoteNodeUpdate(createNodeRecord(), 'body-hash');

  expect(statement.sql).toMatch(/^UPDATE nodes SET/);
  expect(statement.sql).not.toContain('ON CONFLICT');
  expect(statement.sql).toContain('current_version_id = ?');
  expect(statement.sql).toContain('sync_dirty = ?');
  expect(statement.params.at(-5)).toBe(0);
  expect(statement.sql).toContain('WHERE id = ?');
  expect(statement.params).toEqual([
    ...buildRemoteNodeUpsert(createNodeRecord(), 'body-hash').params.slice(1),
    'node-1'
  ]);
});

it('builds remote version upsert only for complete version metadata', () => {
  expect(buildRemoteNodeVersionUpsert(createNodeRecord())?.params).toEqual([
    'phone#1',
    'node-1',
    'desktop#0',
    'phone',
    '2026-04-21T11:00:00.000Z',
    'hash-1',
    'remote body',
    expect.stringContaining('"sequential_reading_enabled":false')
  ]);
  expect(buildRemoteNodeVersionUpsert(createNodeRecord({ version_id: null }))).toBeNull();
});

it('stores a complete incoming body once alongside its metadata snapshot', () => {
  const statement = buildRemoteNodeVersionUpsert(createNodeRecord());
  expect(statement?.params[6]).toBe('remote body');
  expect(JSON.parse(String(statement?.params[7]))).toMatchObject({ content: null });
});

it('stores the leading YAML block beside priority enforcement and clears it when absent', () => {
  const block = '---\ntitle: x\n---\n';
  const withBlock = buildRemoteNodeUpsert(createNodeRecord({
    snapshot: { ...createNodeRecord().snapshot, frontmatter: block }
  }), 'body-hash').params;
  expect(withBlock[5]).toBe(block);
  expect(buildRemoteNodeUpsert(createNodeRecord(), 'body-hash').params[5]).toBeNull();
});
