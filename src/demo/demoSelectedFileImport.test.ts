// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTestZip } from '../../electron/ipc/testZipBuilder';
import { resolvePdfDocumentSurface } from '../app/components/documentPanelPdfView';
import { INBOX_NODE_ID } from '../features/nodes/model/specialNodes';
import { clearDemoNodeSourceDetailsForTests } from '../shared/platform/import/demoNodeSourceDetails';
import type { ChooseEpubSplit } from '../shared/platform/import/selectedEpubImport';
import { loadRuntimeNodeSourceDetails } from '../shared/platform/nodeSourceRuntimeRepository';
import { createDemoAttachmentStore, setDemoAttachmentStoreForTest } from '../shared/platform/runtime/demoAttachmentStore';
import { installDemoRuntimeController, type DemoRuntimeController } from '../shared/platform/runtime/demoRuntime';
import { useWorkspaceStore } from '../store/workspaceStore';

import { importDemoSelectedFiles, type DemoImportHost } from './demoSelectedFileImport';
import { createDemoWorkspaceSnapshot } from './demoWorkspaceSnapshot';

const NOW = '2026-12-08T10:00:00.000Z';
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const demoController = (isDemo: boolean): DemoRuntimeController => ({
  clearLocalData: () => Promise.resolve(false),
  continueToNextPreviewDay: () => undefined,
  getNowIso: realNow => realNow.toISOString(),
  getState: () => ({ clearError: null, importError: null, importedTopicCount: 0, isDemo, manualAdvanceDays: 0, previewDay: 0, startedAt: null }),
  importMarkdown: () => Promise.resolve({ ignoredCount: 0, importedTopicCount: 0 }),
  subscribe: () => () => undefined
});
const blobs = new Map<string, Blob>();
let state = createDemoWorkspaceSnapshot('/en/demo/', new Date(NOW));
let failPut = false;

function host(chooseEpubSplit?: ChooseEpubSplit): DemoImportHost {
  return {
    ...(chooseEpubSplit ? { chooseEpubSplit } : {}),
    getState: () => state, nowIso: () => NOW,
    setState: next => { state = next; useWorkspaceStore.setState(next); }
  };
}
const file = (name: string, content: string | Uint8Array) => {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  return { name, size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
};
const inboxChildren = () => state.nodesById[INBOX_NODE_ID]!.manualChildOrder ?? [];

beforeEach(() => {
  blobs.clear();
  failPut = false;
  clearDemoNodeSourceDetailsForTests();
  installDemoRuntimeController(demoController(true));
  setDemoAttachmentStoreForTest(createDemoAttachmentStore({
    clear: async () => blobs.clear(),
    get: async key => blobs.get(key) ?? null,
    put: async (key, blob) => { if (failPut) throw new Error('quota'); blobs.set(key, blob); }
  }));
  let counter = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:http://demo.test/${counter++}`, revokeObjectURL: () => undefined }));
  state = createDemoWorkspaceSnapshot('/en/demo/', new Date(NOW));
  useWorkspaceStore.setState(state);
});
afterEach(() => { installDemoRuntimeController(demoController(false)); setDemoAttachmentStoreForTest(null); vi.unstubAllGlobals(); });

it('lands an HTML file under Inbox as a topic', async () => {
  const before = inboxChildren().length;
  const result = await importDemoSelectedFiles([file('Page.html', '<html><body><h1>Hello page</h1><p>Body text.</p></body></html>')], host());
  expect(result).toMatchObject({ importedCount: 1, failedCount: 0 });
  expect(inboxChildren()).toHaveLength(before + 1);
  const node = state.nodesById[inboxChildren().at(-1)!]!;
  expect(node).toMatchObject({ kind: 'topic', parentNodeId: INBOX_NODE_ID });
  expect(node.content).toContain('Body text.');
  expect(state.nodeOrder).toContain(node.id);
});

it('writes the images of a ZIP package into the attachment store and references them from the topic', async () => {
  const zip = createTestZip([{ name: 'note.md', content: '# Pictured\n\n![pic](img/a.png)' }, { name: 'img/a.png', content: PNG }]);
  const result = await importDemoSelectedFiles([file('pack.zip', zip)], host());
  expect(result.error).toBeNull();
  expect(result.importedCount).toBe(1);
  const node = state.nodesById[inboxChildren().at(-1)!]!;
  const key = node.resourceReferences![0]!.storage_key;
  expect(node.resourceReferences![0]).toMatchObject({ role: 'image' });
  expect(node.content).toContain(`asset://${key}`);
  expect(blobs.has(key)).toBe(true);
});

const book = () => createTestZip([
  { name: 'mimetype', content: 'application/epub+zip' },
  { name: 'META-INF/container.xml', content: '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>' },
  { name: 'OPS/book.opf', content: `<package><metadata><dc:title>Tiny Book</dc:title></metadata><manifest>
    <item id="p0" href="p0.xhtml" media-type="application/xhtml+xml"/><item id="p1" href="p1.xhtml" media-type="application/xhtml+xml"/>
    <item id="img" href="a.png" media-type="image/png"/>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest>
    <spine><itemref idref="p0"/><itemref idref="p1"/></spine></package>` },
  { name: 'OPS/nav.xhtml', content: '<html><body><nav epub:type="toc"><ol><li><a href="p0.xhtml">One</a></li><li><a href="p1.xhtml">Two</a></li></ol></nav></body></html>' },
  { name: 'OPS/p0.xhtml', content: '<html><body><h1>One</h1><p>First chapter.</p><img src="a.png" alt="x"/></body></html>' },
  { name: 'OPS/p1.xhtml', content: '<html><body><h1>Two</h1><p>Second chapter.</p></body></html>' },
  { name: 'OPS/a.png', content: PNG }
]);

it('splits an EPUB into chapters after the reader chooses and stores its images', async () => {
  const choose: ChooseEpubSplit = async () => ({ mode: 'free', splitDepth: 1 });
  const result = await importDemoSelectedFiles([file('Tiny.epub', book())], host(choose));
  expect(result.error).toBeNull();
  expect(result.importedCount).toBe(1);
  const root = state.nodesById[inboxChildren().at(-1)!]!;
  const chapters = (root.manualChildOrder ?? []).map(id => state.nodesById[id]!);
  expect(chapters.map(node => node.title)).toEqual(['One', 'Two']);
  expect(chapters.every(node => node.parentNodeId === root.id)).toBe(true);
  expect(chapters[0]!.resourceReferences?.[0]?.role).toBe('image');
  expect(blobs.has(chapters[0]!.resourceReferences![0]!.storage_key)).toBe(true);
});

it('writes nothing when the reader cancels the split choice', async () => {
  const before = state;
  const result = await importDemoSelectedFiles([file('Tiny.epub', book())], host(async () => null));
  expect(result).toMatchObject({ cancelledCount: 1, importedCount: 0, failedCount: 0 });
  expect(state).toBe(before);
  expect(blobs.size).toBe(0);
});

it('creates no topic when an attachment cannot be stored', async () => {
  failPut = true;
  const before = state;
  const result = await importDemoSelectedFiles([file('doc.pdf', PDF)], host());
  expect(result).toMatchObject({ importedCount: 0, failedCount: 1 });
  expect(state).toBe(before);
});

it('keeps an imported PDF readable after a reload from the persisted topic and stored bytes', async () => {
  await importDemoSelectedFiles([file('Paper.pdf', PDF)], host());
  const node = state.nodesById[inboxChildren().at(-1)!]!;
  const key = node.resourceReferences![0]!.storage_key;
  expect(key).toMatch(/^[0-9a-f]{64}\.pdf$/u);
  expect(blobs.get(key)?.type).toBe('application/pdf');
  // A reload keeps only the persisted workspace and the attachment store.
  clearDemoNodeSourceDetailsForTests();
  useWorkspaceStore.setState(JSON.parse(JSON.stringify(state)));
  const details = await loadRuntimeNodeSourceDetails(node.id);
  expect(details?.importSource).toMatchObject({ sourceKind: 'pdf', sourceName: 'Paper.pdf' });
  expect(details?.importSource?.sourceLocator).toMatch(/^blob:/u);
  expect(resolvePdfDocumentSurface(node.id, false, details)?.state).toBe('ready');
});

it('refuses a file that would push the snapshot over budget, writes nothing, and still imports the next small file', async () => {
  const before = state;
  const huge = createTestZip([
    { name: 'note.md', content: `# Huge\n\n![pic](img/a.png)\n\n${'word '.repeat(900_000)}` },
    { name: 'img/a.png', content: PNG }
  ]);
  const result = await importDemoSelectedFiles([file('huge.zip', huge), file('Small.html', '<html><body><p>Small body.</p></body></html>')], host());
  expect(result).toMatchObject({ failedCount: 0, importedCount: 1, tooLargeCount: 1 });
  expect(blobs.size).toBe(0);
  expect(state).not.toBe(before);
  expect(inboxChildren()).toHaveLength((before.nodesById[INBOX_NODE_ID]!.manualChildOrder ?? []).length + 1);
  expect(JSON.stringify(state)).not.toContain('word word word');
});

it('leaves state unchanged when the only file is over budget', async () => {
  const before = state;
  const huge = createTestZip([{ name: 'note.md', content: `# Huge\n\n${'word '.repeat(900_000)}` }]);
  const result = await importDemoSelectedFiles([file('huge.zip', huge)], host());
  expect(result).toMatchObject({ failedCount: 0, importedCount: 0, tooLargeCount: 1 });
  expect(result.error).toBeNull();
  expect(state).toBe(before);
});
