// @vitest-environment jsdom
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { buildCanonicalAssetMarkdownUrl } from '../../lib/platform/assetMarkdownUrl';
import { clearDemoNodeSourceDetailsForTests, registerDemoNodeSourceDetails } from '../shared/platform/import/demoNodeSourceDetails';
import { loadRuntimeNodeSourceDetails } from '../shared/platform/nodeSourceRuntimeRepository';
import { setDemoAttachmentStoreForTest, type DemoAttachmentStore } from '../shared/platform/runtime/demoAttachmentStore';
import { installDemoRuntimeController, type DemoRuntimeController } from '../shared/platform/runtime/demoRuntime';

import { createBrowserLocalWorkspaceMutationRepository } from './workspaceMutationRepository';
import { useWorkspaceStore } from './workspaceStore';

const demoController = (isDemo: boolean): DemoRuntimeController => ({
  clearLocalData: () => Promise.resolve(false),
  continueToNextPreviewDay: () => undefined,
  getNowIso: realNow => realNow.toISOString(),
  getState: () => ({ clearError: null, importError: null, importedTopicCount: 0, isDemo, manualAdvanceDays: 0, previewDay: 0, startedAt: null }),
  importMarkdown: () => Promise.resolve({ ignoredCount: 0, importedTopicCount: 0 }),
  subscribe: () => () => undefined
});

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89]);
const HASH = bytesToHex(sha256(PNG));
const BASE64 = btoa(String.fromCharCode(...PNG));
const puts: Array<{ key: string; mime: string }> = [];
const store: DemoAttachmentStore = {
  clear: async () => true,
  get: async () => null,
  put: async (key, _data, mime) => { puts.push({ key, mime }); return true; }
};

function excerptNode(content = `![Image excerpt](${buildCanonicalAssetMarkdownUrl(HASH, 'image/png')})`) {
  return {
    id: 'node-excerpt', parentNodeId: 'demo-pdf-primer', kind: 'topic' as const, title: 'Excerpt 1', isTitleManual: false,
    hasContent: true, content, reveal: null, review: null, hasReveal: false,
    anchorLink: { id: 'anchor-1', kind: 'image-excerpt' as const, locator: { page: 2, rects: [{ x: 0, y: 0, width: 1, height: 1 }] } },
    imageRegions: null, createdAt: '2026-12-08T00:00:00.000Z', updatedAt: '2026-12-08T00:00:00.000Z'
  } as never;
}

beforeEach(() => {
  puts.length = 0;
  setDemoAttachmentStoreForTest(store);
  installDemoRuntimeController(demoController(true));
});
afterEach(() => {
  setDemoAttachmentStoreForTest(null);
  installDemoRuntimeController(demoController(false));
  clearDemoNodeSourceDetailsForTests();
});

it('writes the PNG under its canonical key and acknowledges the created node like desktop', async () => {
  const node = excerptNode();
  const result = await createBrowserLocalWorkspaceMutationRepository()
    .syncPdfImageExcerptCreation({ activeNodeId: 'demo-pdf-primer', attachmentId: HASH, bytesBase64: BASE64, node });
  expect(puts).toEqual([{ key: `${HASH}.png`, mime: 'image/png' }]);
  expect(result?.activeNodeId).toBe('demo-pdf-primer');
  expect(result?.createdNodeIds).toEqual(['node-excerpt']);
  expect(result?.nodes[0]).toMatchObject({
    nodeId: 'node-excerpt', parentNodeId: 'demo-pdf-primer', kind: 'topic', title: 'Excerpt 1',
    content: expect.stringContaining(`asset://${HASH}.png`), anchorLink: { kind: 'image-excerpt' }
  });
});

it('rejects mismatched hashes, bad content and non-demo runtimes without writing', async () => {
  const repo = createBrowserLocalWorkspaceMutationRepository();
  const args = { activeNodeId: 'demo-pdf-primer', attachmentId: HASH, bytesBase64: BASE64, node: excerptNode() };
  expect(await repo.syncPdfImageExcerptCreation({ ...args, attachmentId: 'f'.repeat(64), node: excerptNode(`![x](asset://${'f'.repeat(64)}.png)`) })).toBeNull();
  expect(await repo.syncPdfImageExcerptCreation({ ...args, node: excerptNode('plain') })).toBeNull();
  installDemoRuntimeController(demoController(false));
  expect(await repo.syncPdfImageExcerptCreation(args)).toBeNull();
  expect(puts).toEqual([]);
});

it('lets an excerpt inherit its PDF parent source details so the reader can jump back', async () => {
  registerDemoNodeSourceDetails('demo-pdf-primer', () => ({
    importRuns: [], importSource: null, inheritedFromParent: false, keepImportItem: null, pdfPageDimensions: [], sourceNodeId: 'demo-pdf-primer'
  }));
  useWorkspaceStore.setState({ nodesById: { 'node-excerpt': excerptNode() } });
  const details = await loadRuntimeNodeSourceDetails('node-excerpt');
  expect(details).toMatchObject({ inheritedFromParent: true, sourceNodeId: 'demo-pdf-primer' });
  expect(await loadRuntimeNodeSourceDetails('unknown')).toBeNull();
});
