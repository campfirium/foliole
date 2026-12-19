// @vitest-environment node
import { promises as fs } from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appDataDir = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(appDataDir, 'cache'), app_config_dir: path.join(appDataDir, 'config'),
    app_data_dir: appDataDir, app_log_dir: path.join(appDataDir, 'logs')
  })
}));

import { buildAgentCliBody } from '../../scripts/agent-control/foliole-agent-arguments.mjs';
import {
  closeAgentControlTestServer, readAgentControlTestResponseJson, startAgentControlTestServer
} from '../agentControl/agentControlTestServer.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { runWebLinkImport } from './webLinkImport.js';

const TEXT = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const PAGE = `<html><head><title>Reading | Blog</title></head><body>
  <article><h1>Promoted</h1><p>${TEXT.repeat(8)}</p></article>
  <div class="entry"><h1>Short entry</h1><p>Entry body.</p><p class="share">Share this</p></div></body></html>`;

let endpoint = '';
let server: http.Server;
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-web-page-rule-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  ({ endpoint, server } = await startAgentControlTestServer());
});

afterEach(async () => {
  await closeAgentControlTestServer(server);
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

async function command(name: string, flags: Record<string, string> = {}) {
  const built = buildAgentCliBody(`web-capture/${name}`, flags) as { body: unknown; ok: boolean };
  expect(built.ok).toBe(true);
  const response = await fetch(`${endpoint}/agent-control/v1/web-capture/${name}`, {
    body: JSON.stringify(built.body), headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, method: 'POST'
  });
  return { body: await readAgentControlTestResponseJson(response), status: response.status };
}

/** Imports a link that redirects to `finalUrl`, and reads what reached the library. */
async function importPage(finalUrl: string) {
  const outcome = await runWebLinkImport(`https://short.example/${encodeURIComponent(finalUrl)}`, undefined, {
    fetch: async (input) => String(input) === finalUrl
      ? new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } })
      : new Response(null, { headers: { location: finalUrl }, status: 302 }),
    localizeImages: async (markdown) => ({ imageSources: {}, resourceReferences: [], text: markdown })
  });
  if (outcome.kind !== 'imported') throw new Error(outcome.fallback.reason);
  const row = openDatabaseConnection().driver.queryOne<{ content: string }>('SELECT content FROM nodes WHERE id = ?', [outcome.result.node_id]);
  return { content: row!.content, notice: outcome.result.web_link_fallback?.reason ?? null };
}

it('imports pages by the rule saved for their final address, until the rule is deleted', async () => {
  expect((await importPage('https://blog.example/a/0')).content).toContain('Promoted');

  const saved = await command('rules-save', {
    content_selector: '.entry', remove_selector: '.share, .related', scope: 'https://www.blog.example/a/'
  });
  expect(saved).toEqual({ body: { replaced: false, rule: {
    content_selector: '.entry', remove_selector: '.share, .related', scope: 'blog.example/a', title_selector: null
  } }, status: 200 });

  const ruled = await importPage('https://www.blog.example/a/1');
  expect(ruled.content).toMatch(/^# Short entry\s+Entry body\.\s*$/);
  expect(ruled.notice).toBeNull();
  expect((await importPage('https://blog.example/ab/1')).content).toContain('Promoted');

  // The longest path applies; here its rule finds nothing, so the default detection imports the page and says so.
  expect((await command('rules-save', { content_selector: '.gone', scope: 'blog.example/a/deep' })).status).toBe(200);
  const missed = await importPage('https://blog.example/a/deep/1');
  expect(missed.content).toContain('Promoted');
  expect(missed.notice).toBe('rule_missed');

  expect((await command('rules-save', { content_selector: 'article', scope: 'blog.example/a' })).body.replaced).toBe(true);
  expect(((await command('rules-list')).body.rules as { scope: string }[]).map((rule) => rule.scope))
    .toEqual(['blog.example/a', 'blog.example/a/deep']);
  expect((await command('rules-delete', { scope: 'blog.example/a/deep' })).body).toEqual({ deleted: true });
  expect((await importPage('https://blog.example/a/deep/2')).notice).toBeNull();
});

it('refuses a rule it could never apply, and deleting one that is not there', async () => {
  expect(await command('rules-save', { content_selector: 'div[', scope: 'blog.example' }))
    .toEqual({ body: { error: 'invalid_selector' }, status: 400 });
  // The page parser here reads it, a phone's does not.
  expect(await command('rules-save', { content_selector: 'main:contains("Reading")', scope: 'blog.example' }))
    .toEqual({ body: { error: 'invalid_selector' }, status: 400 });
  expect(await command('rules-save', { content_selector: 'main', scope: 'not a site' }))
    .toEqual({ body: { error: 'invalid_scope' }, status: 400 });
  expect(await command('rules-delete', { scope: 'blog.example' })).toEqual({ body: { error: 'rule_not_found' }, status: 404 });
  expect((await command('rules-list')).body).toEqual({ list_rules: [], rules: [] });
});
