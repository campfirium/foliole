// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { resolvePdfDocumentSurface } from '../app/components/documentPanelPdfView';
import { clearDemoNodeSourceDetailsForTests } from '../shared/platform/demoNodeSourceDetails';
import { loadRuntimeNodeSourceDetails } from '../shared/platform/nodeSourceRuntimeRepository';
import { installDemoRuntimeController, type DemoRuntimeController } from '../shared/platform/runtime/demoRuntime';

import { getDemoTopicsForLocale } from './demoContent';
import { DEMO_GUIDES_NODE_ID } from './demoGuides';
import { DEMO_CAPTURED_VERSION, DEMO_INDEX_CAPTURED_VERSION } from './demoLocalStorage';
import { DEMO_PDF_NODE_ID, DEMO_PDF_STORAGE_KEY, getDemoPdfAnchorNodeId } from './demoPdf';
import { createDemoWorkspaceSnapshot } from './demoWorkspaceSnapshot';
import { repairDemoWorkspaceState } from './demoWorkspaceSnapshotRepair';

const NOW = new Date('2026-12-08T00:00:00.000Z');
const demoController = (isDemo: boolean): DemoRuntimeController => ({
  clearLocalData: () => Promise.resolve(false),
  continueToNextPreviewDay: () => undefined,
  getNowIso: realNow => realNow.toISOString(),
  getState: () => ({ clearError: null, importError: null, importedTopicCount: 0, isDemo, manualAdvanceDays: 0, previewDay: 0, startedAt: null }),
  importMarkdown: () => Promise.resolve({ ignoredCount: 0, importedTopicCount: 0 }),
  subscribe: () => () => undefined
});

beforeEach(() => { clearDemoNodeSourceDetailsForTests(); installDemoRuntimeController(demoController(true)); });
afterEach(() => { installDemoRuntimeController(demoController(false)); vi.restoreAllMocks(); });

it('seeds a PDF topic under Guides right after the rich content guide', () => {
  const snapshot = createDemoWorkspaceSnapshot('/en/demo/', NOW);
  const node = snapshot.nodesById[DEMO_PDF_NODE_ID];
  expect(node).toMatchObject({ kind: 'topic', parentNodeId: DEMO_GUIDES_NODE_ID, title: 'A short primer on incremental reading (PDF)' });
  expect(node?.content).toContain('# A short primer on incremental reading (PDF)');
  const order = snapshot.nodesById[DEMO_GUIDES_NODE_ID]!.manualChildOrder!;
  const anchor = getDemoPdfAnchorNodeId(getDemoTopicsForLocale('en'));
  expect(anchor).not.toBeNull();
  expect(order.indexOf(DEMO_PDF_NODE_ID)).toBe(order.indexOf(anchor!) + 1);
  expect(snapshot.nodeOrder).toContain(DEMO_PDF_NODE_ID);
});

it('gives the reader an absolute URL to the bundled PDF so it opens as a PDF surface', async () => {
  createDemoWorkspaceSnapshot('/en/demo/', NOW);
  const details = await loadRuntimeNodeSourceDetails(DEMO_PDF_NODE_ID);
  expect(details?.importSource).toMatchObject({ sourceKind: 'pdf' });
  expect(details?.importSource?.sourceLocator).toMatch(/^https?:\/\/.+\/demo-assets\/[0-9a-f]{64}\.pdf$/u);
  expect(details?.importSource?.sourceLocator.endsWith(DEMO_PDF_STORAGE_KEY)).toBe(true);
  const surface = resolvePdfDocumentSurface(DEMO_PDF_NODE_ID, false, details);
  expect(surface?.state).toBe('ready');
  expect(surface?.sourceHint).toBe(details?.importSource?.sourceLocator);
});

it('registers the source details again when an existing library is reloaded', async () => {
  const snapshot = createDemoWorkspaceSnapshot('/en/demo/', NOW);
  clearDemoNodeSourceDetailsForTests();
  repairDemoWorkspaceState(snapshot, '/en/demo/');
  expect((await loadRuntimeNodeSourceDetails(DEMO_PDF_NODE_ID))?.sourceNodeId).toBe(DEMO_PDF_NODE_ID);
});

it('adds the PDF once to a library saved before it existed and keeps a later removal', () => {
  const old = createDemoWorkspaceSnapshot('/en/demo/', NOW);
  delete old.nodesById[DEMO_PDF_NODE_ID];
  old.nodeOrder = old.nodeOrder.filter(id => id !== DEMO_PDF_NODE_ID);
  old.nodesById[DEMO_GUIDES_NODE_ID] = { ...old.nodesById[DEMO_GUIDES_NODE_ID]!, manualChildOrder: old.nodesById[DEMO_GUIDES_NODE_ID]!.manualChildOrder!.filter(id => id !== DEMO_PDF_NODE_ID) };
  old.capturedWorkspaceVersion = DEMO_INDEX_CAPTURED_VERSION;
  const seeded = repairDemoWorkspaceState(old, '/en/demo/');
  expect(seeded.capturedWorkspaceVersion).toBe(DEMO_CAPTURED_VERSION);
  expect(seeded.nodesById[DEMO_PDF_NODE_ID]).toBeDefined();
  expect(seeded.nodesById[DEMO_GUIDES_NODE_ID]!.manualChildOrder).toContain(DEMO_PDF_NODE_ID);
  const again = repairDemoWorkspaceState(seeded, '/en/demo/');
  expect(again.nodeOrder.filter(id => id === DEMO_PDF_NODE_ID)).toHaveLength(1);
});

it('leaves node source details to the native runtime outside the Demo', async () => {
  installDemoRuntimeController(demoController(false));
  createDemoWorkspaceSnapshot('/en/demo/', NOW);
  expect(await loadRuntimeNodeSourceDetails(DEMO_PDF_NODE_ID)).toBeNull();
});
