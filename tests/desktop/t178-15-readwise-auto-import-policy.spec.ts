import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

import type { ElectronApplication, Locator, TestInfo } from '@playwright/test';

import { createDefaultImportManagerSettings } from '../../lib/core/import/importManagerSettings';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsCategory } from './harness/settings';
import {
  createT178ApiAcceptanceSession,
  seedCompletedReadwiseApiMode,
  type T178AcceptanceSession
} from './harness/t178ApiAcceptanceSession';

const ARTIFACT_DIR = path.resolve('.tmp/artifacts/desktop-acceptance');
const POLICY = {
  articleWithHighlights: 'inbox', articleWithoutHighlights: 'off',
  bookWithHighlights: 'external', bookWithoutHighlights: 'inbox', version: 1
} as const;

async function captureMatrix(dialog: Locator, testInfo: TestInfo, name: string) {
  const matrix = dialog.getByRole('group', {
    name: /^(Readwise import rules|Readwise 导入规则)$/
  });
  await expect(matrix).toBeVisible();
  await mkdir(ARTIFACT_DIR, { recursive: true });
  const target = path.join(ARTIFACT_DIR, `${name}-${process.platform}.png`);
  await matrix.screenshot({ path: target });
  await testInfo.attach(name, { contentType: 'image/png', path: target });
}

async function installApiFixture(app: ElectronApplication) {
  await app.evaluate(() => {
    const documents = {
      'api-article-highlighted': { category: 'article', title: 'API Article Highlighted' },
      'api-article-plain': { category: 'article', title: 'API Article Plain' },
      'api-book-highlighted': { category: 'epub', title: 'API Book Highlighted' },
      'api-book-plain': { category: 'epub', title: 'API Book Plain' }
    } as const;
    globalThis.fetch = async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/api/v2/export/') return Response.json({ nextPageCursor: null, results: [
        { external_id: 'api-article-highlighted', highlights: [{ external_id: 'api-highlight-a', text: 'article quote' }], source: 'reader' },
        { external_id: 'api-book-highlighted', highlights: [{ external_id: 'api-highlight-b', text: 'book quote' }], source: 'reader' }
      ] });
      const category = url.searchParams.get('category');
      if (category === 'highlight') return Response.json({ nextPageCursor: null, results: [
        { category: 'highlight', id: 'api-highlight-a', parent_id: 'api-article-highlighted' },
        { category: 'highlight', id: 'api-highlight-b', parent_id: 'api-book-highlighted' }
      ] });
      if (category === 'note') return Response.json({ nextPageCursor: null, results: [] });
      const id = url.searchParams.get('id');
      if (id?.startsWith('api-highlight-')) return Response.json({ results: [{
        category: 'highlight', id, parent_id: id.endsWith('a') ? 'api-article-highlighted' : 'api-book-highlighted'
      }] });
      if (id && id in documents) {
        const item = documents[id as keyof typeof documents];
        return Response.json({ results: [{ ...item, id,
          ...(url.searchParams.has('withHtmlContent') ? { html_content: `<p>${item.title} body</p>` } : {}) }] });
      }
      const result = category === 'article' ? [{ ...documents['api-article-plain'], id: 'api-article-plain' }]
        : category === 'epub' ? [{ ...documents['api-book-plain'], id: 'api-book-plain' }] : [];
      return Response.json({ nextPageCursor: null, results: result });
    };
  });
}

async function runApiFixture(app: ElectronApplication) {
  await app.evaluate(async (_electron, input) => {
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!moduleApi || !pathApi) throw new Error('Node built-ins unavailable.');
    const require = moduleApi.createRequire(pathApi.join(input.cwd, 'package.json'));
    const connection = require(pathApi.join(input.cwd, 'dist/electron/database/connection.js'));
    const identity = require(pathApi.join(input.cwd, 'dist/electron/database/readwiseRemoteIdentity.js'));
    const secret = require(pathApi.join(input.cwd, 'dist/electron/import/readwiseApiSecret.js'));
    const settings = require(pathApi.join(input.cwd, 'dist/electron/database/settingsStore.js'));
    return connection.runWithDatabaseConnectionOwner(() => {
      const source = identity.createReadwiseRemoteSource('2026-09-10T00:00:00.000Z');
      const secretRef = 'readwise-api-00000000-0000-4000-8000-000000000015.bin';
      secret.writeReadwiseApiSecret(secretRef, 't178-15-token');
      identity.saveReadwiseConnectionState(
        { secretRef, state: 'connected', verifiedAt: '2026-09-10T00:00:00.000Z' },
        source,
        '2026-09-10T00:00:00.000Z'
      );
      settings.saveJsonSetting('import_manager_settings', {
        ...(settings.loadJsonSetting('import_manager_settings') ?? {}),
        readwiseAutoImportPolicy: input.policy
      });
    });
  }, { cwd: process.cwd(), policy: POLICY });
}

async function inspectProjection(app: ElectronApplication) {
  return app.evaluate((_electron, cwd) => {
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!moduleApi || !pathApi) throw new Error('Node built-ins unavailable.');
    const require = moduleApi.createRequire(pathApi.join(cwd, 'package.json'));
    const connection = require(pathApi.join(cwd, 'dist/electron/database/connection.js'));
    return connection.runWithDatabaseConnectionOwner(() => {
      const driver = connection.openDatabaseConnection().driver;
      return {
        external: driver.queryAll('SELECT title FROM external_documents WHERE is_present=1 ORDER BY title'),
        inbox: driver.queryAll(`SELECT title FROM nodes WHERE deleted_at IS NULL AND parent_id='special-inbox' AND
          (title LIKE 'Article %' OR title LIKE 'Book %' OR title LIKE 'API %') ORDER BY title`)
      };
    });
  }, process.cwd());
}

test('routes four representative API inputs through the import policy', async ({ browserName }, testInfo) => {
  void browserName;
  test.info().annotations.push({ type: 'calibrated-ms', description: String(120_000) });
  const stateRoot = await mkdtemp(path.join(os.tmpdir(), 'foliole-t178-15-'));
  let session: T178AcceptanceSession | null = null;
  try {
    session = await createT178ApiAcceptanceSession(stateRoot);
    await expectWorkspaceShell(session.firstWindow);
    const settings = { ...createDefaultImportManagerSettings(), readwiseAutoImportPolicy: POLICY,
      readwiseSourceMode: 'api' as const };
    await installApiFixture(session.electronApp);
    await runApiFixture(session.electronApp);
    await seedCompletedReadwiseApiMode(session.electronApp);
    await expect.poll(async () => {
      try {
        await session!.firstWindow.evaluate((nextSettings) => (
          window.electronAPI.invoke('run_readwise_reader_import', { settings: nextSettings })
        ), settings);
        return 'completed';
      } catch (error) {
        if (String(error).includes('sqlite connection is owned')) return 'waiting';
        throw error;
      }
    }, { timeout: 90_000 }).toBe('completed');
    expect(await inspectProjection(session.electronApp)).toEqual({
      external: [{ title: 'API Book Highlighted' }],
      inbox: [{ title: 'API Article Highlighted' }, { title: 'API Book Plain' }]
    });
    await session.firstWindow.reload();
    await expectWorkspaceShell(session.firstWindow);
    const dialog = await openSettingsCategory(session.firstWindow, 'ReadwiseReader');
    await captureMatrix(dialog, testInfo, 't178-15-api-policy');
  } finally {
    await session?.close().catch(() => undefined);
    await rm(stateRoot, { force: true, recursive: true });
  }
});
