import type { ElectronApplication } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

const NODE_ID = 'playwright-save-retry';

async function setNodeWritesBlocked(electronApp: ElectronApplication, operation: 'INSERT' | 'UPDATE', blocked: boolean) {
  // Startup reads may still hold the connection, which refuses schema changes until they finish.
  await expect(() => electronApp.evaluate(async (_, args) => {
    const require = process.getBuiltinModule('module')!.createRequire(`${process.cwd()}/package.json`);
    const connection = require(`${process.cwd()}/dist/electron/database/connection.js`);
    await connection.runWithDatabaseConnectionOwner(() => {
      const { sqlite: db, dbPath } = connection.openDatabaseConnection();
      if (!dbPath.includes('foliole-playwright')) throw new Error('Expected an isolated test library');
      db.exec(args.blocked
        ? `CREATE TEMP TRIGGER block_node_writes BEFORE ${args.operation} ON main.nodes BEGIN SELECT RAISE(ABORT, 'blocked for test'); END`
        : 'DROP TRIGGER temp.block_node_writes');
    });
  }, { blocked, operation })).toPass({ timeout: 10_000 });
}

async function closeWindowAndReturn(electronApp: ElectronApplication) {
  return electronApp.evaluate(async ({ BrowserWindow, dialog }) => {
    const original = dialog.showMessageBox;
    const asked = Promise.withResolvers<string[] | undefined>();
    dialog.showMessageBox = (async (_window: unknown, options: Electron.MessageBoxOptions) => {
      asked.resolve(options.buttons);
      return { checkboxChecked: false, response: options.cancelId ?? 0 };
    }) as typeof dialog.showMessageBox;
    const window = BrowserWindow.getAllWindows().find((entry) => entry.webContents.getURL().includes('index.html') || entry.isResizable())!;
    window.close();
    const buttons = await asked.promise;
    dialog.showMessageBox = original;
    return { buttonCount: buttons?.length, open: !window.isDestroyed() };
  });
}

test('stores a failed edit on its own once the library accepts writes again', async ({ desktopSession, desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await page.evaluate(async (id) => {
    await window.__folioleWorkspaceDebug?.seedNodes([{ id, content: 'Before', kind: 'topic', title: 'Save retry' }], { persist: true });
  }, NODE_ID);
  await page.reload();
  await expectWorkspaceShell(page);
  const exitFlow = page.getByRole('button', { name: /Exit Flow|退出 Flow/ });
  if (await exitFlow.isVisible()) await exitFlow.click();
  await page.evaluate((id) => window.__folioleWorkspaceDebug?.openNode(id), NODE_ID);
  await expect.poll(() => page.evaluate(() => window.__folioleDebug?.getEditorContent?.('prompt-editor'))).toBe('Before');

  await setNodeWritesBlocked(desktopSession.electronApp, 'UPDATE', true);
  await page.locator('.prompt-editor-host .cm-content').click();
  await page.evaluate(() => window.__folioleDebug?.setEditorSelection?.('prompt-editor', 0, 0));
  await page.keyboard.insertText('Typed while saving fails. ');
  expect(await page.evaluate(() => window.__folioleFlushPendingEditorDraftBeforeClose?.())).toBe(false);
  expect((await loadNodeDocument(page, NODE_ID))?.content).toBe('Before');
  await expect(page.getByTestId('unsaved-content-notice')).toBeVisible({ timeout: 15_000 });
  expect(await closeWindowAndReturn(desktopSession.electronApp)).toEqual({ buttonCount: 2, open: true });

  await setNodeWritesBlocked(desktopSession.electronApp, 'UPDATE', false);
  await expect.poll(async () => (await loadNodeDocument(page, NODE_ID))?.content, { timeout: 15_000 })
    .toBe('Typed while saving fails. Before');
  await expect(page.getByTestId('unsaved-content-notice')).toBeHidden();
});

test('reopens quick capture with the typed text after a failed save', async ({ desktopSession, desktopWindow }) => {
  const { electronApp } = desktopSession;
  await expectWorkspaceShell(desktopWindow);
  await setNodeWritesBlocked(electronApp, 'INSERT', true);
  await electronApp.evaluate(() => {
    const state = globalThis as typeof globalThis & { captureIssues?: string[]; captureResult?: unknown };
    state.captureIssues = [];
    state.captureResult = undefined;
    void globalThis.__folioleRunGlobalClipToInboxForTests?.({
      clipboardRef: { availableFormats: () => [], readBookmark: () => ({ title: '', url: '' }), readBuffer: () => Buffer.alloc(0),
        readHTML: () => '', readImage: () => ({ isEmpty: () => true }), readRTF: () => '', readText: () => '' } as never,
      platform: 'darwin',
      presentIssue: async (status) => { state.captureIssues?.push(status); return true; },
      runMacosCopy: async () => ({ copyWritten: false, permission: 'granted' }),
      showDesktopToast: () => ({ close: () => undefined, update: () => undefined }) as never
    }).then((result) => { state.captureResult = result; });
  });
  const panel = async () => {
    for (const page of electronApp.windows()) if (await page.locator('#capture').count().catch(() => 0)) return page;
    return null;
  };
  await expect.poll(async () => Boolean(await panel())).toBe(true);
  const entry = (await panel())!.locator('#capture');
  await expect(entry).toBeFocused();
  await entry.fill('Thought typed before the save failed');
  await entry.press('Enter');

  await expect.poll(() => electronApp.evaluate(() =>
    (globalThis as typeof globalThis & { captureIssues?: string[] }).captureIssues)).toEqual(['textNotSaved']);
  await expect(entry).toHaveValue('Thought typed before the save failed');

  await setNodeWritesBlocked(electronApp, 'INSERT', false);
  await entry.press('Enter');
  await expect.poll(() => electronApp.evaluate(() =>
    Boolean((globalThis as typeof globalThis & { captureResult?: { import_id?: string } }).captureResult?.import_id))).toBe(true);
});
