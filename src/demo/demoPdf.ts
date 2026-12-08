import { buildPdfReaderPlaceholder } from '../../lib/core/import/pdfReaderPlaceholder';
import type { Node } from '../features/nodes/model/nodeTypes';
import { registerDemoNodeSourceDetails, toDemoStaticAssetAbsoluteUrl } from '../shared/platform/demoNodeSourceDetails';

import { getDemoTopicNodeId, type DemoTopic } from './demoContent';
import { DEMO_GUIDES_NODE_ID } from './demoGuides';

export const DEMO_PDF_NODE_ID = 'demo-pdf-primer';
export const DEMO_PDF_STORAGE_KEY = '50ef504eef9395eaf4538972601e07feddb588af50232b44151ab96e1f16d67b.pdf';
export const DEMO_PDF_TITLE = 'A short primer on incremental reading (PDF)';

/** Idempotent: the reader asks for this node's source details on every open, so it runs wherever the node can exist. */
export function registerDemoPdfSourceDetails(timestamp = new Date().toISOString()) {
  registerDemoNodeSourceDetails(DEMO_PDF_NODE_ID, () => ({
    importRuns: [],
    importSource: {
      firstImportedAt: timestamp,
      lastContentFingerprint: DEMO_PDF_STORAGE_KEY,
      lastImportedAt: timestamp,
      latestNodeId: DEMO_PDF_NODE_ID,
      pdfIndexStatus: null,
      provider: 'desktop_text_file',
      sourceFingerprint: DEMO_PDF_STORAGE_KEY,
      sourceKind: 'pdf',
      sourceLocator: toDemoStaticAssetAbsoluteUrl(DEMO_PDF_STORAGE_KEY),
      sourceName: DEMO_PDF_TITLE
    },
    inheritedFromParent: false,
    keepImportItem: null,
    pdfPageDimensions: [],
    sourceNodeId: DEMO_PDF_NODE_ID
  }));
}

export function createDemoPdfNode(timestamp: string): Node {
  registerDemoPdfSourceDetails(timestamp);
  const content = buildPdfReaderPlaceholder(`${DEMO_PDF_TITLE}.pdf`);
  return {
    id: DEMO_PDF_NODE_ID,
    parentNodeId: DEMO_GUIDES_NODE_ID,
    kind: 'topic',
    title: DEMO_PDF_TITLE,
    isTitleManual: true,
    content,
    openingText: null,
    reveal: null,
    review: null,
    reading: null,
    bodyStatus: 'ready',
    hasContent: true,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

/** Places the PDF topic right after the rich-content guide when the Guides list has one, else last. */
export function insertDemoPdfChild(childIds: readonly string[], afterId: string | null): string[] {
  const rest = childIds.filter(id => id !== DEMO_PDF_NODE_ID);
  const at = afterId ? rest.indexOf(afterId) : -1;
  return at < 0 ? [...rest, DEMO_PDF_NODE_ID] : [...rest.slice(0, at + 1), DEMO_PDF_NODE_ID, ...rest.slice(at + 1)];
}

export function getDemoPdfAnchorNodeId(topics: readonly DemoTopic[]) {
  const guide = topics.find(topic => topic.parentId === null && topic.slug === 'reading-rich-content');
  return guide ? getDemoTopicNodeId(guide) : null;
}
