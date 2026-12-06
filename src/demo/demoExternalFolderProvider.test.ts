import { beforeEach, expect, it, vi } from 'vitest';

import { INBOX_NODE_ID } from '../features/nodes/model/specialNodes';
import {
  installExternalFolderRuntimeProvider,
  resetExternalFolderRuntimeProviderForTest
} from '../shared/platform/externalFolderRuntime';
import {
  loadExternalSourceSettingsFolders,
  resetExternalSourceSettingsFoldersCacheForTest,
  saveExternalSourceSettingsFolders
} from '../shared/platform/externalSourceSettingsRepository';
import { useWorkspaceStore } from '../store/workspaceStore';

import { canonicalGuidePath, DEFAULT_DEMO_TOPIC, getDemoTopicsForLocale } from './demoContent';
import { createDemoExternalFolderProvider } from './demoExternalFolderProvider';
import { DEMO_SAMPLE_FOLDER_ID } from './demoExternalSampleFolder';
import { createDemoWorkspaceSnapshot, renderDemoTopicMarkdown } from './demoWorkspaceSnapshot';

type FakeHandle = FakeFileHandle | FakeDirectoryHandle;

class FakeFileHandle {
  kind = 'file' as const;

  constructor(public name: string, private file: File) {}

  getFile() {
    return Promise.resolve(this.file);
  }
}

class FakeDirectoryHandle {
  kind = 'directory' as const;

  constructor(public name: string, private items: [string, FakeHandle][]) {}

  async *entries() {
    for (const item of this.items) {
      yield item;
    }
  }
}

function createTextFile(name: string, content: string) {
  const file = new File([content], name, {
    lastModified: Date.parse('2026-06-20T00:00:00.000Z'),
    type: 'text/plain'
  });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
  return file;
}

async function loadConnectedFolders(provider: ReturnType<typeof createDemoExternalFolderProvider>) {
  return (await provider.loadFolders())!.filter((folder) => !folder.isSample);
}

beforeEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/en/demo/');
  useWorkspaceStore.setState(createDemoWorkspaceSnapshot(canonicalGuidePath(DEFAULT_DEMO_TOPIC!.slug)));
});

it('indexes top-level markdown and text files while ignoring hidden, nested, and unsupported entries', async () => {
  const directory = new FakeDirectoryHandle('Samples', [
    ['guide.md', new FakeFileHandle('guide.md', createTextFile('guide.md', '# Guide\nBody'))],
    ['plain.txt', new FakeFileHandle('plain.txt', createTextFile('plain.txt', 'Plain text'))],
    ['image.png', new FakeFileHandle('image.png', createTextFile('image.png', 'png'))],
    ['.secret.md', new FakeFileHandle('.secret.md', createTextFile('.secret.md', 'hidden'))],
    ['nested', new FakeDirectoryHandle('nested', [])]
  ]);
  vi.stubGlobal('showDirectoryPicker', vi.fn(() => Promise.resolve(directory)));
  const provider = createDemoExternalFolderProvider();

  await expect(provider.selectFolderPath()).resolves.toBe('Samples');
  const folders = await loadConnectedFolders(provider);
  expect(folders).toHaveLength(1);
  expect(folders?.[0]).toMatchObject({ documentCount: 2, folderPath: 'Samples', status: 'ready' });
  const entries = await provider.loadBrowseEntries(folders![0]!.id);
  expect(entries?.map((entry) => entry.fileName)).toEqual(['guide.md', 'plain.txt']);
  expect(entries?.map((entry) => entry.title)).toEqual(['guide', 'plain']);
});

it('loads preview content through the synthetic locator', async () => {
  const directory = new FakeDirectoryHandle('Samples', [
    ['guide.md', new FakeFileHandle('guide.md', createTextFile('guide.md', '# Guide\nBody'))]
  ]);
  vi.stubGlobal('showDirectoryPicker', vi.fn(() => Promise.resolve(directory)));
  const provider = createDemoExternalFolderProvider();

  await provider.selectFolderPath();
  const folder = (await loadConnectedFolders(provider))![0]!;
  const entry = (await provider.loadBrowseEntries(folder.id))![0]!;
  const preview = await provider.loadPreview(entry.absolutePath);

  expect(preview).toMatchObject({
    absolutePath: entry.absolutePath,
    content: '# Guide\nBody',
    editable: false,
    extension: 'md',
    folderId: folder.id
  });
});

it('imports markdown and text files into the demo Inbox', async () => {
  const directory = new FakeDirectoryHandle('Samples', [
    ['plain.txt', new FakeFileHandle('plain.txt', createTextFile('plain.txt', 'Plain text'))]
  ]);
  vi.stubGlobal('showDirectoryPicker', vi.fn(() => Promise.resolve(directory)));
  const provider = createDemoExternalFolderProvider();

  await provider.selectFolderPath();
  const folder = (await loadConnectedFolders(provider))![0]!;
  const entry = (await provider.loadBrowseEntries(folder.id))![0]!;
  const result = await provider.importDocument(entry.absolutePath);

  expect(result?.node_id).toBeTruthy();
  const state = useWorkspaceStore.getState();
  const importedFolder = state.nodesById[state.nodesById[result!.node_id!]!.parentNodeId!];
  expect(importedFolder).toMatchObject({
    parentNodeId: INBOX_NODE_ID,
    title: 'Imported Markdown'
  });
  expect(state.nodesById[result!.node_id!]).toMatchObject({
    title: 'plain'
  });
});

it('reports unsupported browsers through selectFolderPath', async () => {
  const provider = createDemoExternalFolderProvider();

  await expect(provider.selectFolderPath()).rejects.toThrow('does not support choosing folders');
});

it('offers the existing guides as a read-only sample folder in the page language', async () => {
  const provider = createDemoExternalFolderProvider();
  const [sample] = (await provider.loadFolders())!;
  const entries = (await provider.loadBrowseEntries(sample!.id))!;
  const topics = getDemoTopicsForLocale('en');

  expect(sample).toMatchObject({ documentCount: topics.length, folderPath: 'Sample folder', isSample: true });
  expect(entries.map((entry) => entry.title)).toEqual(topics.map((topic) => topic.title));
  await expect(provider.loadPreview(entries[0]!.absolutePath)).resolves.toMatchObject({
    content: renderDemoTopicMarkdown(topics[0]!),
    editable: false
  });
});

it('follows the page language and tells subscribers once', async () => {
  const provider = createDemoExternalFolderProvider();
  const listener = vi.fn();
  provider.subscribeFolders(listener);
  window.history.replaceState(null, '', '/zh-hans/demo/');

  await provider.rebuildIndex(DEMO_SAMPLE_FOLDER_ID);
  await provider.rebuildIndex(DEMO_SAMPLE_FOLDER_ID);

  expect(listener).toHaveBeenCalledTimes(1);
  expect(listener.mock.calls[0]![0][0]).toMatchObject({ folderPath: '示例文件夹' });
  const [entry] = (await provider.loadBrowseEntries(DEMO_SAMPLE_FOLDER_ID))!;
  expect(entry!.title).toBe(getDemoTopicsForLocale('zh-hans')[0]!.title);
});

it('keeps the sample out of folder settings, the workspace archive and removal', async () => {
  const directory = new FakeDirectoryHandle('Samples', []);
  vi.stubGlobal('showDirectoryPicker', vi.fn(() => Promise.resolve(directory)));
  const provider = createDemoExternalFolderProvider();
  installExternalFolderRuntimeProvider(provider);
  resetExternalSourceSettingsFoldersCacheForTest();
  await provider.selectFolderPath();

  const configured = await loadExternalSourceSettingsFolders();
  expect(configured?.map((folder) => folder.folderPath)).toEqual(['Samples']);
  await saveExternalSourceSettingsFolders([]);
  expect((await provider.loadFolders())!.map((folder) => folder.id)).toEqual([DEMO_SAMPLE_FOLDER_ID]);
  expect(JSON.stringify({ ...window.localStorage })).not.toContain(DEMO_SAMPLE_FOLDER_ID);
  resetExternalFolderRuntimeProviderForTest();
});
