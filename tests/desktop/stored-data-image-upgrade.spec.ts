import { mkdir } from 'node:fs/promises';
import process from 'node:process';

import { launchDesktopSession } from '../../scripts/desktop/playwright-desktop-harness.mjs';

import { expect, test, type DesktopSession } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const FIXTURE = 'tests/desktop/harness/storedDataImageLibrary.cjs';

interface NodeFacts {
  anchor_link: string | null; content: string; current_version_id: string | null;
  deleted_at: string | null; id: string; parent_id: string | null; updated_at: string;
}
interface LibraryFacts {
  inline: unknown[]; log: unknown[]; nodes: NodeFacts[]; reading: unknown; review: unknown[];
}

function runFixture<T>(session: DesktopSession, name: 'prepareOlderLibrary' | 'readLibraryFacts') {
  return session.electronApp.evaluate((_, { file, name }) => {
    const require = process.getBuiltinModule('module')!.createRequire(`${process.cwd()}/package.json`);
    return require(`${process.cwd()}/${file}`)[name]();
  }, { file: FIXTURE, name }) as Promise<T>;
}

function node(facts: LibraryFacts, id: string) {
  return facts.nodes.find(candidate => candidate.id === id)!;
}

function expectAnchorsOnText(facts: LibraryFacts) {
  const anchored = facts.nodes.filter(candidate => candidate.anchor_link);
  expect(anchored).toHaveLength(6);
  for (const child of anchored) {
    const { locator } = JSON.parse(child.anchor_link!) as { locator: { from: number; to: number; originalText: string } };
    expect(node(facts, child.parent_id!).content.slice(locator.from, locator.to)).toBe(locator.originalText);
  }
}

function expectConverted(facts: LibraryFacts) {
  expect(facts.inline).toEqual([]);
  const book = node(facts, 't900-book').content;
  expect(book.match(/asset:\/\/[0-9a-f]{64}\.png/g)).toHaveLength(2);
  expect(book).toContain('closing mark');
  for (const part of facts.nodes.filter(candidate => candidate.id.startsWith('node-body-part-'))) {
    expect(part.content).toBe('');
  }
  expect(node(facts, 't900-syntax').content.match(/asset:\/\//g)).toHaveLength(3);
  expect(node(facts, 't900-trashed').deleted_at).not.toBeNull();
  expect(node(facts, 't900-trashed').content).toContain('asset://');
  expectAnchorsOnText(facts);
  expect(facts.reading).toEqual({ repetition_count: 4, next_at: '2026-09-01T00:00:00.000Z' });
  expect(facts.review).toEqual([{ due: '2027-01-01T00:00:00.000Z', reps: 4, stability: 12 }]);
  expect(facts.log).toEqual([{ id: 't900-review', grade: 3, reviewed_at: '2026-08-01T00:00:00.000Z' }]);
}

async function expectImagesWithMenu(session: DesktopSession, nodeId: string, alts: string[]) {
  const page = session.firstWindow;
  await page.evaluate(id => window.__folioleWorkspaceDebug?.openNode?.(id), nodeId);
  for (const alt of alts) {
    const image = page.locator(`.prompt-editor-host img[alt="${alt}"]`).first();
    await image.scrollIntoViewIfNeeded();
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    // The image cloze overlay lies over the picture, so click the point as a reader would.
    await image.click({ button: 'right', force: true });
    await expect(page.getByRole('menuitem', { name: /^(Copy image|复制图片)$/ })).toBeVisible();
    await page.keyboard.press('Escape');
  }
}

async function preMigrationBackups(session: DesktopSession) {
  const entries = await session.firstWindow.evaluate(async () =>
    await window.electronAPI?.invoke('list_sqlite_backups', {})) as Array<{ fileName: string; kind: string }>;
  // Migration restore points are stored as rollback files and listed as snapshots.
  return entries.filter(entry => entry.kind === 'snapshot').map(entry => entry.fileName);
}

async function expectUpgradedLibrary(session: DesktopSession) {
  await expectWorkspaceShell(session.firstWindow);
  await expect.poll(async () => (await runFixture<LibraryFacts>(session, 'readLibraryFacts')).inline).toEqual([]);
  const facts = await runFixture<LibraryFacts>(session, 'readLibraryFacts');
  expectConverted(facts);
  expect((await preMigrationBackups(session)).length).toBeGreaterThan(0);
  await expectImagesWithMenu(session, 't900-book', ['Opening', 'Cut']);
  await mkdir('.tmp/artifacts/T900', { recursive: true });
  await session.firstWindow.screenshot({ path: '.tmp/artifacts/T900/upgraded-split-material.png' });
  await expectImagesWithMenu(session, 't900-syntax', ['Inline', 'Reference', 'Tag']);
  await session.firstWindow.screenshot({ path: '.tmp/artifacts/T900/upgraded-material.png' });
}

test('upgrades an older library with every inline image form and stays unchanged afterwards', async ({ desktopSession }) => {
  test.setTimeout(240_000);
  await expectWorkspaceShell(desktopSession.firstWindow);
  const seeded = await runFixture<{ cutSurvivedSplit: number; parts: number }>(desktopSession, 'prepareOlderLibrary');
  expect(seeded.parts).toBeGreaterThan(0);
  expect(seeded.cutSurvivedSplit).toBe(0);
  const env = { ...process.env, FOLIOLE_ELECTRON_TEST_STATE_ROOT: desktopSession.target.runtimeStateRoot };
  await desktopSession.electronApp.close();

  let restarted: DesktopSession | null = null;
  try {
    restarted = await launchDesktopSession({ env }) as DesktopSession;
    await expectUpgradedLibrary(restarted);
    const upgraded = await runFixture<LibraryFacts>(restarted, 'readLibraryFacts');
    const backups = await preMigrationBackups(restarted);
    await restarted.close();

    restarted = await launchDesktopSession({ env }) as DesktopSession;
    await expectWorkspaceShell(restarted.firstWindow);
    const again = await runFixture<LibraryFacts>(restarted, 'readLibraryFacts');
    expect(again).toEqual(upgraded);
    expect(await preMigrationBackups(restarted)).toEqual(backups);
    await restarted.firstWindow.evaluate(async () =>
      await window.electronAPI?.invoke('restore_nodes', { nodeIds: ['t900-trashed'] }));
    await expect.poll(async () => node(await runFixture<LibraryFacts>(restarted!, 'readLibraryFacts'),
      't900-trashed').deleted_at).toBeNull();
    expect(node(await runFixture<LibraryFacts>(restarted, 'readLibraryFacts'), 't900-trashed').content)
      .toBe(node(upgraded, 't900-trashed').content);
  } finally {
    await restarted?.close();
  }
});
