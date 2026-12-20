// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createKeywordVirtualNodeFilter } from '../../lib/core/nodes/virtualNodeFilter';
import { resolvePdfDocumentSurface } from '../app/components/documentPanelPdfView';
import { INBOX_NODE_ID } from '../features/nodes/model/specialNodes';
import { loadRuntimePdfDocumentSettings } from '../shared/platform/appSettingsState';
import { clearDemoNodeSourceDetailsForTests } from '../shared/platform/import/demoNodeSourceDetails';
import { loadRuntimeNodeSourceDetails } from '../shared/platform/nodeSourceRuntimeRepository';
import { installDemoRuntimeController, type DemoRuntimeController } from '../shared/platform/runtime/demoRuntime';

import { DEMO_GUIDES_NODE_ID } from './demoGuides';
import { DEMO_CAPTURED_VERSION, DEMO_PDF_CAPTURED_VERSION } from './demoLocalStorage';
import {
  DEMO_SAMPLE_PDFS,
  DEMO_SAMPLES_NODE_ID,
  DEMO_SAMPLES_TITLE,
  getDemoSampleChildOrder
} from './demoPdf';
import { DEMO_SAMPLE_ARTICLES } from './demoSampleArticles';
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

it('seeds sample articles and bundled academic PDFs under Samples while keeping Guides pure', () => {
  const snapshot = createDemoWorkspaceSnapshot('/en/demo/', NOW);
  const samplesFolder = snapshot.nodesById[DEMO_SAMPLES_NODE_ID];
  expect(samplesFolder).toMatchObject({
    kind: 'folder',
    parentNodeId: null,
    title: DEMO_SAMPLES_TITLE,
    manualChildOrder: [
      'demo-sample-pdf-wozniak-1994',
      'demo-sample-pdf-tabibian-2019',
      'demo-sample-rule-of-72'
    ]
  });
  for (const article of DEMO_SAMPLE_ARTICLES) {
    expect(snapshot.nodesById[article.id]).toMatchObject({ kind: 'topic', parentNodeId: DEMO_SAMPLES_NODE_ID, title: article.title });
    expect(snapshot.nodesById[DEMO_GUIDES_NODE_ID]?.manualChildOrder).not.toContain(article.id);
  }
  for (const sample of DEMO_SAMPLE_PDFS) {
    const node = snapshot.nodesById[sample.id];
    expect(node).toMatchObject({ kind: 'topic', parentNodeId: DEMO_SAMPLES_NODE_ID, title: sample.title });
    expect(node?.content).toContain(`# ${sample.title}`);
    expect(snapshot.nodesById[DEMO_GUIDES_NODE_ID]?.manualChildOrder).not.toContain(sample.id);
  }
});

it('gives the reader absolute URLs to both bundled PDFs so each opens as a PDF surface', async () => {
  createDemoWorkspaceSnapshot('/en/demo/', NOW);
  for (const sample of DEMO_SAMPLE_PDFS) {
    const details = await loadRuntimeNodeSourceDetails(sample.id);
    expect(details?.importSource).toMatchObject({ sourceKind: 'pdf', sourceName: sample.title });
    expect(details?.importSource?.sourceLocator).toMatch(/^https?:\/\/.+\/demo-assets\/[0-9a-f]{64}\.pdf$/u);
    expect(details?.importSource?.sourceLocator.endsWith(sample.storageKey)).toBe(true);
    const surface = resolvePdfDocumentSurface(sample.id, false, details);
    expect(surface?.state).toBe('ready');
    expect(surface?.sourceHint).toBe(details?.importSource?.sourceLocator);
  }
});

it('ships page sizes and the reading view so a sample shows without measuring its pages first', async () => {
  createDemoWorkspaceSnapshot('/en/demo/', NOW);
  const views = JSON.parse((await loadRuntimePdfDocumentSettings())?.['foliole-pdf-document-views'] ?? '{}') as Record<string, unknown>;
  for (const sample of DEMO_SAMPLE_PDFS) {
    const details = await loadRuntimeNodeSourceDetails(sample.id);
    expect(details?.pdfPageDimensions).toHaveLength(sample.pageSizes.length);
    expect(views[sample.fingerprint]).toMatchObject({ mode: 'auto', automaticVersion: 1, automatic: { width: 1, height: 1 } });
  }
});

it('registers the source details again when an existing library is reloaded', async () => {
  const snapshot = createDemoWorkspaceSnapshot('/en/demo/', NOW);
  clearDemoNodeSourceDetailsForTests();
  repairDemoWorkspaceState(snapshot, '/en/demo/');
  for (const sample of DEMO_SAMPLE_PDFS) {
    expect((await loadRuntimeNodeSourceDetails(sample.id))?.sourceNodeId).toBe(sample.id);
  }
});

it('auto-upgrades older snapshots by retiring untouched old presets, seeding Samples, and keeping visitor nodes', () => {
  const old = createDemoWorkspaceSnapshot('/en/demo/', NOW);
  const sampleIds = [DEMO_SAMPLES_NODE_ID, ...getDemoSampleChildOrder()];
  for (const id of sampleIds) delete old.nodesById[id];
  old.nodeOrder = old.nodeOrder.filter(id => !sampleIds.includes(id));
  old.nodesById['demo-reading-rich-content'] = {
    ...old.nodesById['demo-welcome-to-foliole']!,
    id: 'demo-reading-rich-content',
    title: 'Reading rich content',
    content: "![logo](asset://622848b47af2c8d2f27874b3c923edf61833d221442a23a7fe4a3377fa0fd640.png)\nconsole.log(greet('Foliole'));",
    reading: { ...old.nodesById['demo-welcome-to-foliole']!.reading!, repetitionCount: 0 }
  };
  old.nodesById['demo-pdf-primer'] = {
    ...old.nodesById['demo-welcome-to-foliole']!,
    id: 'demo-pdf-primer',
    title: 'A short primer on incremental reading (PDF)',
    reading: null
  };
  old.nodesById['demo-index-sample'] = {
    ...old.nodesById['demo-welcome-to-foliole']!,
    id: 'demo-index-sample',
    kind: 'folder',
    specialKind: 'virtual',
    title: '挖空',
    virtualFilter: createKeywordVirtualNodeFilter('挖空')
  };
  const retiredIds = ['demo-reading-rich-content', 'demo-pdf-primer', 'demo-index-sample'];
  old.nodeOrder.push(...retiredIds);
  old.nodesById[DEMO_GUIDES_NODE_ID] = {
    ...old.nodesById[DEMO_GUIDES_NODE_ID]!,
    manualChildOrder: [...(old.nodesById[DEMO_GUIDES_NODE_ID]!.manualChildOrder ?? []), 'demo-reading-rich-content', 'demo-pdf-primer']
  };
  old.nodesById['visitor-topic'] = { ...old.nodesById['demo-welcome-to-foliole']!, id: 'visitor-topic', parentNodeId: INBOX_NODE_ID, title: 'My own topic' };
  old.nodeOrder.push('visitor-topic');
  old.activeNodeId = 'demo-pdf-primer';
  old.capturedWorkspaceVersion = DEMO_PDF_CAPTURED_VERSION;

  const upgraded = repairDemoWorkspaceState(old, '/en/demo/');
  expect(upgraded.capturedWorkspaceVersion).toBe(DEMO_CAPTURED_VERSION);
  expect(upgraded.activeNodeId).toBe('demo-welcome-to-foliole');
  for (const id of retiredIds) {
    expect(upgraded.nodesById[id]).toBeUndefined();
    expect(upgraded.nodeOrder).not.toContain(id);
    expect(upgraded.nodesById[DEMO_GUIDES_NODE_ID]?.manualChildOrder).not.toContain(id);
  }
  expect(upgraded.nodesById['visitor-topic']?.title).toBe('My own topic');
  expect(upgraded.nodesById[DEMO_SAMPLES_NODE_ID]?.manualChildOrder).toEqual(getDemoSampleChildOrder());
  expect(upgraded.nodeOrder.indexOf(DEMO_SAMPLES_NODE_ID)).toBeLessThan(upgraded.nodeOrder.indexOf(INBOX_NODE_ID));

  const again = repairDemoWorkspaceState(upgraded, '/en/demo/');
  for (const id of sampleIds) {
    expect(again.nodeOrder.filter(candidate => candidate === id)).toHaveLength(1);
  }
});

it('preserves retired presets when the visitor edited them or created child excerpts/items under them', () => {
  const old = createDemoWorkspaceSnapshot('/en/demo/', NOW);
  old.nodesById['demo-index-sample'] = {
    ...old.nodesById['demo-welcome-to-foliole']!,
    id: 'demo-index-sample',
    kind: 'folder',
    specialKind: 'virtual',
    title: 'My custom index',
    virtualFilter: createKeywordVirtualNodeFilter('memory')
  };
  old.nodesById['demo-pdf-primer'] = {
    ...old.nodesById['demo-welcome-to-foliole']!,
    id: 'demo-pdf-primer',
    title: 'A short primer on incremental reading (PDF)',
    reading: null
  };
  old.nodesById['visitor-excerpt'] = {
    ...old.nodesById['demo-welcome-to-foliole']!,
    id: 'visitor-excerpt',
    parentNodeId: 'demo-pdf-primer',
    title: 'Region excerpt'
  };
  old.nodesById['demo-reading-rich-content'] = {
    ...old.nodesById['demo-welcome-to-foliole']!,
    id: 'demo-reading-rich-content',
    title: 'Reading rich content',
    content: 'Visitor edited this text with ==a highlight==.'
  };
  old.nodeOrder.push('demo-index-sample', 'demo-pdf-primer', 'visitor-excerpt', 'demo-reading-rich-content');
  old.capturedWorkspaceVersion = DEMO_PDF_CAPTURED_VERSION;

  const upgraded = repairDemoWorkspaceState(old, '/en/demo/');
  expect(upgraded.nodesById['demo-index-sample']?.title).toBe('My custom index');
  expect(upgraded.nodesById['demo-pdf-primer']).toBeDefined();
  expect(upgraded.nodesById['visitor-excerpt']?.parentNodeId).toBe('demo-pdf-primer');
  expect(upgraded.nodesById['demo-reading-rich-content']?.content).toContain('==a highlight==');
});

it('leaves node source details to the native runtime outside the Demo', async () => {
  installDemoRuntimeController(demoController(false));
  createDemoWorkspaceSnapshot('/en/demo/', NOW);
  for (const sample of DEMO_SAMPLE_PDFS) {
    expect(await loadRuntimeNodeSourceDetails(sample.id)).toBeNull();
  }
});
