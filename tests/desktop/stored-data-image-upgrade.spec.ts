import { mkdir } from 'node:fs/promises';
import process from 'node:process';

import { launchDesktopSession } from '../../scripts/desktop/playwright-desktop-harness.mjs';

import { expect, test, type DesktopSession } from './harness/fixtures';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

const ID = 't900-inline-image';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=';
const BODY = `Before the picture.\n\n![Inline](data:image/png;base64,${PNG})\n\nAfter the picture.\n`;

// Writes the way an older release stored the material, then marks the library as that release's.
async function prepareOlderLibrary(session: DesktopSession) {
  await expectWorkspaceShell(session.firstWindow);
  await session.electronApp.evaluate(async (_, { id, body }) => {
    const require = process.getBuiltinModule('module')!.createRequire(`${process.cwd()}/package.json`);
    const connection = require(`${process.cwd()}/dist/electron/database/connection.js`);
    const mutations = require(`${process.cwd()}/dist/electron/database/nodeMutations.js`);
    const version = require(`${process.cwd()}/dist/electron/database/storedDataImageMigrationVersion.js`);
    await new Promise<void>(resolve => setImmediate(resolve));
    connection.runWithDatabaseConnectionOwner(() => {
      const { sqlite, dbPath } = connection.openDatabaseConnection();
      if (!dbPath.includes('foliole-playwright') && !dbPath.includes('.tmp')) throw new Error('Fixture must use isolated library');
      const now = new Date().toISOString();
      mutations.upsertNodeSnapshot({ nodeId: id, kind: 'topic', title: 'Inline image', content: body, parentNodeId: null,
        isTitleManual: true, reveal: null, anchorLink: null, position: 0, createdAt: now, updatedAt: now });
      sqlite.pragma(`user_version = ${version.storedDataImageMigrationTarget() - 1}`);
    });
  }, { id: ID, body: BODY });
}

test('moves inline images into attachments while an older library starts', async ({ desktopSession }, testInfo) => {
  let restarted: DesktopSession | null = null;
  try {
    await prepareOlderLibrary(desktopSession);
    const env = { ...process.env, FOLIOLE_ELECTRON_TEST_STATE_ROOT: desktopSession.target.runtimeStateRoot };
    await desktopSession.electronApp.close();
    restarted = await launchDesktopSession({ env });
    await expectWorkspaceShell(restarted.firstWindow);
    await expect.poll(async () => (await loadNodeDocument(restarted!.firstWindow, ID))?.content)
      .toMatch(/^Before the picture\.\n\n!\[Inline\]\(asset:\/\/[0-9a-f]{64}\.png\)\n\nAfter the picture\.\n$/);
    await restarted.firstWindow.evaluate((id) => window.__folioleWorkspaceDebug?.openNode?.(id), ID);
    const image = restarted.firstWindow.locator('.prompt-editor-host img[alt="Inline"]').first();
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    await mkdir(`${process.cwd()}/.tmp/artifacts/T900`, { recursive: true });
    await testInfo.attach('upgraded-material', { contentType: 'image/png', body:
      await restarted.firstWindow.screenshot({ path: `${process.cwd()}/.tmp/artifacts/T900/upgraded-material.png` }) });
  } finally {
    await restarted?.close();
  }
});
