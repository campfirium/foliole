import process from 'node:process';

import { launchDesktopSession } from '../../scripts/desktop/playwright-desktop-harness.mjs';

import { expect, test, type DesktopSession } from './harness/fixtures';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

const ID = 't291-legacy-body';
const HEADER = '---\nauthor: Ada\n---\n';
const BODY = 'Canonical historical article.\n';
const LEGACY = HEADER + BODY;

async function readFacts(session: DesktopSession) {
  return session.electronApp.evaluate(async (_, id) => {
    const require = process.getBuiltinModule('module')!.createRequire(`${process.cwd()}/package.json`);
    const connection = require(`${process.cwd()}/dist/electron/database/connection.js`);
      await new Promise<void>(resolve => setImmediate(resolve));
    return connection.runWithDatabaseConnectionOwner(() => {
      const db = connection.openDatabaseConnection().sqlite;
      return { node: db.prepare('SELECT current_version_id, content, frontmatter FROM nodes WHERE id = ?').get(id),
        versions: db.prepare('SELECT version_id, parent_version_id, body_text FROM node_sync_versions WHERE object_id = ?').all(id),
        repair: db.prepare("SELECT * FROM legacy_body_migration_progress WHERE migration_id = 'legacy-current-body-v1'").get() };
    });
  }, ID);
}

async function prepareLegacyLibrary(session: DesktopSession) {
  await expectWorkspaceShell(session.firstWindow);
  await session.firstWindow.evaluate(async ({ id, content }) => {
    await window.__folioleWorkspaceDebug?.seedNodes?.([
      { id: 'legacy-holder', content: '', title: 'Fixture folder', kind: 'folder' },
      { id, content, title: 'Historical body', kind: 'topic' }
    ], { persist: true });
  }, { id: ID, content: LEGACY });
  await expect.poll(async () => (await loadNodeDocument(session.firstWindow, ID))?.content).toBe(LEGACY);
  return await session.electronApp.evaluate(async (_, { id, body }) => {
    const require = process.getBuiltinModule('module')!.createRequire(`${process.cwd()}/package.json`);
    const connection = require(`${process.cwd()}/dist/electron/database/connection.js`);
      await new Promise<void>(resolve => setImmediate(resolve));
    const blobs = require(`${process.cwd()}/dist/lib/core/database/contentBodyBlobs.js`);
    const versions = require(`${process.cwd()}/dist/electron/database/nodeSyncVersionFromDriver.js`);
    const bodies = require(`${process.cwd()}/dist/lib/core/database/nodeBodyMutation.js`);
    const migrationFixture = require(`${process.cwd()}/dist/electron/database/numberedMigrationTestSupport.js`);
    const retention = require(`${process.cwd()}/dist/lib/core/database/nodeVersionRetentionSchemaStatements.js`);
    const historical = require(`${process.cwd()}/dist/electron/database/historicalMigration.test-support.js`);
    return connection.runWithDatabaseConnectionOwner(() => {
      const { sqlite: db, driver, dbPath } = connection.openDatabaseConnection();
      if (!dbPath.includes('foliole-playwright') && !dbPath.includes('.tmp')) throw new Error('Fixture must use isolated library');
      blobs.upsertTextBodyBlob(driver, '', new Date().toISOString());
      bodies.writeNodeBody({ driver, nodeId: id, title: 'Historical body', content: '', updatedAt: new Date().toISOString() });
      versions.flushNodeSyncVersionWithDriver(driver, id, 'native-fixture', new Date().toISOString());
      const node = db.prepare('SELECT current_version_id FROM nodes WHERE id = ?').get(id);
      bodies.writeNodeBody({ driver, nodeId: id, title: 'Historical body', content: body, updatedAt: new Date().toISOString() });
      blobs.upsertTextBodyBlob(driver, body, new Date().toISOString());
      db.prepare('UPDATE nodes SET sync_dirty = 0 WHERE id = ?').run(id);
      db.prepare('DELETE FROM data_migration_state WHERE migration_id LIKE ?').run('legacy-%');
      db.prepare('DELETE FROM legacy_body_migration_progress WHERE migration_id LIKE ?').run('legacy-%');
      db.prepare('DELETE FROM data_migration_state WHERE migration_id LIKE ?').run('released-body-%');
      db.prepare('DELETE FROM legacy_body_migration_progress WHERE migration_id LIKE ?').run('released-body-%');
      migrationFixture.restorePreCurrentParentOrderFixture(db);
      for (const statement of retention.NODE_VERSION_RETENTION_SCHEMA_STATEMENTS) db.exec(statement);
      // A version 123 library predates the daily flow, so the isolated fixture holds none of it.
      for (const table of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'daily_flow%' ORDER BY rowid DESC").pluck().all()) {
        db.exec(`DELETE FROM ${table}`);
      }
      historical.restoreEmptyLegacyDailyFlowSchema(db);
      db.pragma('user_version = 123');
      return { version: node.current_version_id, dbPath,
        legacyBody: db.prepare('SELECT body_text FROM node_sync_versions WHERE version_id = ?').pluck().get(node.current_version_id) };
    });
  }, { id: ID, body: LEGACY });
}

test('upgrades an isolated legacy library, reads and edits its repaired body and survives process restart', async ({ desktopSession }, testInfo) => {
  let restarted: DesktopSession | null = null;
  let reopened: DesktopSession | null = null;
  try {
    const fixture = await prepareLegacyLibrary(desktopSession);
    expect(fixture.legacyBody).toBe('');
    const env = { ...process.env, FOLIOLE_ELECTRON_TEST_STATE_ROOT: desktopSession.target.runtimeStateRoot };
    await desktopSession.electronApp.close();
    restarted = await launchDesktopSession({ env });
    await expectWorkspaceShell(restarted.firstWindow);
    // The leading YAML moves out of the repaired body even though the schema step found the version empty.
    await expect.poll(() => loadNodeDocument(restarted!.firstWindow, ID)).toMatchObject({ content: BODY, frontmatter: HEADER });
    await restarted.firstWindow.evaluate((id) => window.__folioleWorkspaceDebug?.openNode?.(id), ID);
    await expect.poll(() => restarted!.firstWindow.evaluate(() => window.__folioleDebug?.getEditorContent?.('prompt-editor'))).toBe(BODY);
    const after = await readFacts(restarted);
    expect(after.node.current_version_id).not.toBe(fixture.version);
    expect(after.versions.find((row: { version_id: string }) => row.version_id === fixture.version)?.body_text).toBe('');
    expect(after.node).toMatchObject({ content: BODY, frontmatter: HEADER });
    const current = after.versions.find((row: { version_id: string }) => row.version_id === after.node.current_version_id);
    expect(current?.body_text).toBe(BODY);
    // The repair's own version keeps the whole legacy text and is the parent of the move.
    expect(after.versions.find((row: { version_id: string }) => row.version_id === current?.parent_version_id)?.body_text).toBe(LEGACY);
    const edited = `${BODY}Persisted edit after upgrade.`;
    await restarted.firstWindow.locator('.prompt-editor-host .cm-content').focus();
    await restarted.firstWindow.evaluate((position) => window.__folioleDebug?.setEditorSelection?.('prompt-editor', position, position), BODY.length);
    await restarted.firstWindow.keyboard.insertText('Persisted edit after upgrade.');
    await expect.poll(async () => (await loadNodeDocument(restarted!.firstWindow, ID))?.content).toBe(edited);
    await restarted.electronApp.close();
    reopened = await launchDesktopSession({ env });
    await expectWorkspaceShell(reopened.firstWindow);
    await expect.poll(async () => (await loadNodeDocument(reopened!.firstWindow, ID))?.content).toBe(edited);
    const final = await readFacts(reopened);
    expect(final.repair).toEqual(after.repair);
    // Later edits may retire a superseded topic body, but the old version record stays.
    expect(final.versions.map((row: { version_id: string }) => row.version_id)).toContain(fixture.version);
    await reopened.firstWindow.evaluate(id => window.__folioleWorkspaceDebug?.openNode?.(id), ID);
    await expect.poll(() => reopened!.firstWindow.evaluate(() =>
      window.__folioleDebug?.getEditorContent?.('prompt-editor'))).toBe(edited);
    await testInfo.attach('reopened-body', {
      body: await reopened.firstWindow.screenshot(), contentType: 'image/png' });
    await testInfo.attach('legacy-body-upgrade', { body: JSON.stringify({ fixture, after, final }, null, 2), contentType: 'application/json' });
  } finally {
    await reopened?.close();
    await restarted?.close();
  }
});
