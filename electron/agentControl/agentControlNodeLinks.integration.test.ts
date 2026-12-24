// @vitest-environment node
import { promises as fs } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-agent-control-node-links-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { syncNodeSearchIndexForNodeIds } from '../../lib/core/database/workspaceSearchIndex.js';
import { runAgentCli } from '../../scripts/agent-control/foliole-agent.mjs';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertNodeSnapshot } from '../database/nodeMutations.js';

import { createAgentControlHttpServer } from './agentControlServer.js';

const NOW = '2026-07-05T00:00:00.000Z';
const link = (id: string) => `foliole://node/${id}`;
let tempRoot = '';
let server: http.Server;
let endpoint = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-agent-control-node-links-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  insertNode({ content: 'Whole article body', id: 'node-article', title: 'Article' });
  insertNode({ content: 'Copied passage', id: 'node-excerpt', parentId: 'node-article', title: 'Excerpt' });
  server = createAgentControlHttpServer({
    appVersion: '0.1.0-test', auditSink: () => undefined, token: 'test-token'
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => { server.close(() => resolve()); });
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

function insertNode(input: { content: string; id: string; parentId?: string; title: string }) {
  upsertNodeSnapshot({
    anchorLink: null, content: input.content, createdAt: NOW, hideTitleHeading: false, imageRegions: null,
    isTitleManual: true, kind: 'topic', nodeId: input.id, parentNodeId: input.parentId ?? null,
    position: null, reveal: null, title: input.title, updatedAt: NOW
  });
}

async function call(route: string, body: object) {
  const response = await fetch(`${endpoint}/agent-control/v1/${route}`, {
    body: JSON.stringify(body),
    headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
    method: 'POST'
  });
  return { body: await response.json(), status: response.status };
}

it('reads the full text from nothing but a copied link', async () => {
  const descriptor = path.join(tempRoot, 'session.json');
  await fs.writeFile(descriptor, JSON.stringify({ capabilities: ['materials.read'], endpoint, token: 'test-token' }));
  const read = (id: string) => runAgentCli([
    'materials/read', '--descriptor', descriptor, '--id', id, '--content-mode', 'full'
  ]);

  const byLink = await read(link('node-excerpt'));

  expect(byLink).toMatchObject({
    output: { material: {
      content: 'Copied passage',
      id: 'node-excerpt',
      link: link('node-excerpt'),
      parents: [{ id: 'node-article', link: link('node-article'), title: 'Article' }]
    } },
    status: 0
  });
  expect(byLink).toEqual(await read('node-excerpt'));
});

it('returns links from search and child lists that read back the same content', async () => {
  const children = await call('materials/list-children', { parent_id: link('node-article') });
  syncNodeSearchIndexForNodeIds(openDatabaseConnection().driver, ['node-excerpt']);
  const search = await call('materials/search', { query: 'Copied passage' });

  expect(children.body).toMatchObject({
    children: [{ id: 'node-excerpt', link: link('node-excerpt') }],
    parent: { id: 'node-article', link: link('node-article') }
  });
  const hit = search.body.results.find((result: { id: string }) => result.id === 'node-excerpt');
  expect(hit.link).toBe(link('node-excerpt'));
  expect((await call('materials/read', { id: hit.link })).body.material.content).toBe('Copied passage');
});

it('reads a virtual Folder from its link and links its Topics', async () => {
  const created = await call('virtual-folders/create', { title: 'Reading list' });
  await call('virtual-folders/add-items', { folder_id: created.body.folder.id, material_ids: ['node-article'] });
  const listed = await call('virtual-folders/list', {});
  const folder = listed.body.virtual_folders[0];

  const read = await call('virtual-folders/read', { id: folder.link });

  expect(read.body).toMatchObject({
    folder: { id: folder.id, link: link(folder.id) },
    items: [{ material: { id: 'node-article', link: link('node-article') } }]
  });
});

it('tells a broken link apart from content that is not here', async () => {
  expect(await call('materials/read', { id: 'foliole://node/' })).toEqual({ body: { error: 'invalid_request' }, status: 400 });
  expect(await call('materials/list-children', { parent_id: 'foliole://node/' }))
    .toEqual({ body: { error: 'invalid_request' }, status: 400 });
  expect(await call('materials/read', { id: link('node-elsewhere') }))
    .toEqual({ body: { error: 'not_found' }, status: 404 });
});
