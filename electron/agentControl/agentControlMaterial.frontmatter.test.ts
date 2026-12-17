// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-agent-control-material-frontmatter-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { updateAgentControlMaterial } from './agentControlMaterialMutations.js';
import { readAgentControlMaterial } from './agentControlMaterials.js';
import { createAgentControlMaterial } from './agentControlMaterialStructureMutations.js';
import { createAgentControlTextExcerpt } from './agentControlTextExcerpt.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-agent-control-material-frontmatter-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

function readField(id: string) {
  return openDatabaseConnection().driver.queryOne<{ content: string; frontmatter: string | null }>(
    'SELECT content, frontmatter FROM nodes WHERE id = ?', [id]);
}

it('splits YAML out of agent-written text and reads it back joined', () => {
  const source = '---\ntags: [a]\n---\n\n# Note\n\nAlpha text here.';
  const created = createAgentControlMaterial({ content: source, kind: 'topic', parentId: null, title: 'Note' });
  const material = readAgentControlMaterial(created.material.id)!;
  expect(readField(material.id)).toEqual({ content: '\n# Note\n\nAlpha text here.', frontmatter: '---\ntags: [a]\n---\n' });
  expect(readAgentControlMaterial(material.id, 'full')?.content).toBe(source);

  const edited = '---\ntags: [b]\n---\n\n# Note\n\nAlpha text here.';
  updateAgentControlMaterial({ content: edited, expectedUpdatedAt: material.updated_at, id: material.id });
  expect(readField(material.id)?.frontmatter).toBe('---\ntags: [b]\n---\n');

  const current = readAgentControlMaterial(material.id, 'full')!;
  updateAgentControlMaterial({ content: '# Note\n\nAlpha text here.', expectedUpdatedAt: current.updated_at, id: material.id });
  expect(readField(material.id)).toEqual({ content: '# Note\n\nAlpha text here.', frontmatter: null });
});

it('maps excerpt offsets read from the joined text onto the body', () => {
  const source = '---\ntags: [a]\n---\n\n# Note\n\nAlpha text here.';
  const created = createAgentControlMaterial({ content: source, kind: 'topic', parentId: null, title: 'Note' });
  const material = readAgentControlMaterial(created.material.id)!;
  const from = source.indexOf('Alpha');
  const child = createAgentControlTextExcerpt({
    expectedUpdatedAt: material.updated_at, from, sourceId: material.id, to: from + 'Alpha text here.'.length
  });
  const anchor = openDatabaseConnection().driver.queryOne<{ anchor_link: string }>(
    'SELECT anchor_link FROM nodes WHERE id = ?', [child.id])!;
  const locator = (JSON.parse(anchor.anchor_link) as { locator: { from: number; to: number } }).locator;
  expect(readField(material.id)!.content.slice(locator.from, locator.to)).toBe('Alpha text here.');
});
