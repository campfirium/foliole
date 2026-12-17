// @vitest-environment node
import { File } from 'node:buffer';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTestZip } from '../../electron/ipc/testZipBuilder';
import type { NativeCompanionFramedFileRequest } from '../../lib/platform/nativeCompanionFramedFilesContract';
import { createSearchLibrary, reopenSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { loadCompanionWorkspaceNode } from '../shared/platform/companion/runtime/companionWorkspaceNodeStore';
import { companionAttachmentNativeFiles } from '../shared/platform/companion/sync/framed/companionAttachmentNativeFiles.testSupport';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';

import { createCompanionFileImportHandler } from './companionFileImportActions';

const native = vi.hoisted(() => ({ access: null as null | ((input: NativeCompanionFramedFileRequest) => Promise<unknown>) }));
vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false }, registerPlugin: () => ({
    ...createCompanionNativeSyncStub(), accessFramedSyncFile: async (input: NativeCompanionFramedFileRequest) =>
      input.operation === 'remove' ? {} : native.access!(input)
  }) };
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let library: Awaited<ReturnType<typeof createSearchLibrary>>;
let directory: string;
beforeEach(async () => {
  library = await createSearchLibrary(0);
  directory = path.join(library.root, 'attachments');
  await mkdir(directory);
  native.access = companionAttachmentNativeFiles(directory);
});
afterEach(async () => { await library.close(); });

async function importFile(bytes: Uint8Array | string, name: string) {
  const workspace = { refreshAfterMutation: async () => (await loadCompanionWorkspaceSyncState()).workspace_snapshot };
  const source = new File([typeof bytes === 'string' ? bytes : Uint8Array.from(bytes)], name);
  return createCompanionFileImportHandler(workspace)(source);
}

const topics = () => library.database.prepare("SELECT id,title FROM nodes WHERE kind='topic' AND deleted_at IS NULL ORDER BY title")
  .all() as { id: string; title: string }[];

it('imports every note of a package with the images beside it and lists the ones that are absent', async () => {
  const zip = createTestZip([
    { name: 'book/first.md', content: '# First\n\n![One](images/figure%20one.png)\n\n![Gone](images/gone.png)' },
    { name: 'book/second.md', content: '# Second\n\n<img src="images/figure one.png" alt="Two">\n\n![Out][ref]\n\n[ref]: ../../outside.png\n\n![Text](images/note.png)' },
    { name: 'book/images/figure one.png', content: PNG, compression: 'deflate' },
    { name: 'book/images/note.png', content: 'not an image' },
    { name: '__MACOSX/book/._first.md', content: 'metadata' }
  ]);
  const result = await importFile(zip, 'book.zip');
  expect(result).toMatchObject({ importWarning: 'images', skippedImages: [
    { sourceName: 'first.md', suggestPackage: false, images: [{ path: 'images/gone.png', reason: 'missing' }] },
    { sourceName: 'second.md', suggestPackage: false, images: expect.arrayContaining([
      { path: '../../outside.png', reason: 'missing' }, { path: 'images/note.png', reason: 'unsupported' }]) }
  ] });
  const imported = topics();
  expect(imported.map(topic => topic.title)).toEqual(['First', 'Second']);
  const published = (await readdir(directory)).filter(file => !file.startsWith('.'));
  await reopenSearchLibrary(library.root, '2026-11-30T04:00:00Z');
  const [first, second] = await Promise.all(imported.map(topic => loadCompanionWorkspaceNode(topic.id)));
  const key = /asset:\/\/([0-9a-f]{64}\.png)/.exec(first!.content)![1]!;
  expect(published).toEqual([key]);
  expect(first!.content).toContain('![Gone](images/gone.png)');
  expect(second!.content).toContain(`![Two](asset://${key})`);
  expect(second!.content).toContain('![Text](images/note.png)');
  expect(first!.resourceReferences).toEqual([{ storage_key: key, original_name: 'figure one.png', role: 'image' }]);
});

it.each([
  ['no Markdown', createTestZip([{ name: 'images/a.png', content: PNG }]), 'zip-no-markdown'],
  ['a broken package', Buffer.from('not a zip at all, just some bytes that go on'), 'zip-unreadable']
])('imports nothing from %s and says why', async (_, bytes, error) => {
  expect(await importFile(bytes, 'broken.zip')).toEqual({ error });
  expect(topics()).toEqual([]);
});

it('leaves no topic behind when a later note of the package cannot be stored', async () => {
  library.database.exec("CREATE TEMP TRIGGER fail_second BEFORE INSERT ON nodes WHEN NEW.title='Second' BEGIN SELECT RAISE(ABORT,'stop'); END");
  const zip = createTestZip([{ name: 'a.md', content: '# First\n\nBody' }, { name: 'b.md', content: '# Second\n\nBody' }]);
  expect(await importFile(zip, 'pair.zip')).toEqual({ error: 'save-failed' });
  expect(topics()).toEqual([]);
});

it('lists the images a single Markdown file names and suggests packing them with it', async () => {
  const result = await importFile('# Note\n\n![Figure](images/figure%20one.png)', 'note.md');
  expect(result).toMatchObject({ importWarning: 'images', skippedImages: [
    { sourceName: 'note.md', suggestPackage: true, images: [{ path: 'images/figure one.png', reason: 'missing' }] }] });
});

it('imports a saved web page with its image folder as one Topic with TeX formulas', async () => {
  const page = '<!doctype html><html><body><nav><a href="#S1">1 Intro</a></nav>'
    + '<p>Energy <math alttext="E=mc^2"><mi>E</mi></math>.</p><img src="Paper_files/fig.png" alt="Fig"></body></html>';
  const zip = createTestZip([
    { name: 'Paper.html', content: page },
    { name: 'Paper_files/fig.png', content: PNG },
    { name: 'Paper_files/frame.html', content: '<p>Advert</p>' }
  ]);
  expect(await importFile(zip, 'paper.zip')).not.toHaveProperty('error');
  const imported = topics();
  expect(imported).toHaveLength(1);
  await reopenSearchLibrary(library.root, '2026-11-30T04:00:00Z');
  const node = await loadCompanionWorkspaceNode(imported[0]!.id);
  expect(node!.content).toMatch(/^Energy \$E=mc\^2\$\.\n\n!\[Fig\]\(asset:\/\/[0-9a-f]{64}\.png\)$/);
});
