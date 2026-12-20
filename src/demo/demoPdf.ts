import { buildPdfReaderPlaceholder } from '../../lib/core/import/pdfReaderPlaceholder';
import type { Node } from '../features/nodes/model/nodeTypes';
import { PDF_AUTOMATIC_VIEW_VERSION, FULL_PDF_VIEW } from '../features/pdf/model/pdfReadingView';
import { registerDemoPdfReadingViews } from '../shared/platform/appSettingsState';
import { registerDemoNodeSourceDetails, toDemoStaticAssetAbsoluteUrl } from '../shared/platform/import/demoNodeSourceDetails';

import { createDemoSampleArticleNodes, DEMO_SAMPLE_ARTICLES } from './demoSampleArticles';

export const DEMO_SAMPLES_NODE_ID = 'demo-samples';
export const DEMO_SAMPLES_TITLE = 'Samples';

const SAMPLES_TITLE_BY_LOCALE: Record<string, string> = {
  de: 'Beispiele',
  en: 'Samples',
  es: 'Ejemplos',
  fr: 'Exemples',
  hi: 'नमूने',
  it: 'Esempi',
  ja: 'サンプル',
  ko: '예시',
  pl: 'Przykłady',
  pt: 'Exemplos',
  ru: 'Примеры',
  'zh-hans': '示例',
  'zh-hant': '範例'
};

export function getDemoSamplesTitle(locale = 'en') {
  return SAMPLES_TITLE_BY_LOCALE[locale] ?? DEMO_SAMPLES_TITLE;
}

export function localizeDemoSamplesTitle(node: Node, locale: string): Node {
  const title = getDemoSamplesTitle(locale);
  const untouched = Object.values(SAMPLES_TITLE_BY_LOCALE).includes(node.title);
  return untouched && title !== node.title ? { ...node, title } : node;
}

export interface DemoSamplePdfDefinition {
  readonly id: string;
  /** pdf.js document fingerprint, the key of the reader's per-document view. */
  readonly fingerprint: string;
  /** [width, height] of every page at scale 1. */
  readonly pageSizes: readonly (readonly [number, number])[];
  readonly storageKey: string;
  readonly title: string;
}

export const DEMO_SAMPLE_PDFS: readonly DemoSamplePdfDefinition[] = [
  {
    id: 'demo-sample-pdf-wozniak-1994',
    fingerprint: 'b87fbba362a04e468e924109106ba610',
    pageSizes: [[542.15979, 757.68], [545.28, 759.36], [542.16, 757.68], [542.16, 757.68]],
    storageKey: 'daf811b8a54df886c204db71cea49696874e86b209ac1d92c4cda0a2c993cd0c.pdf',
    title: 'Optimization of repetition spacing in the practice of learning'
  },
  {
    id: 'demo-sample-pdf-tabibian-2019',
    fingerprint: '7eeed7bd8101f54fcd305e074a2489bb',
    pageSizes: [[585, 783], [585, 783], [585, 783], [585, 783], [585, 783], [585, 783]],
    storageKey: '09d384c552eabf8107357fd4f14e0a2aea996a976f779ac940b309c35847d7cc.pdf',
    title: 'Enhancing human learning via spaced repetition optimization'
  }
];

/** Idempotent: the reader asks for each PDF node's source details on open, so it runs wherever the nodes exist. */
export function registerDemoPdfSourceDetails(timestamp = new Date().toISOString()) {
  // The bundled files never change, so ship what the reader would measure before showing the first page.
  registerDemoPdfReadingViews(Object.fromEntries(DEMO_SAMPLE_PDFS.map(sample => [sample.fingerprint, {
    mode: 'auto' as const,
    automatic: FULL_PDF_VIEW,
    automaticVersion: PDF_AUTOMATIC_VIEW_VERSION,
    manual: null
  }])));
  for (const sample of DEMO_SAMPLE_PDFS) {
    registerDemoNodeSourceDetails(sample.id, () => ({
      importRuns: [],
      importSource: {
        firstImportedAt: timestamp,
        lastContentFingerprint: sample.storageKey,
        lastImportedAt: timestamp,
        latestNodeId: sample.id,
        pdfIndexStatus: null,
        provider: 'desktop_text_file',
        sourceFingerprint: sample.storageKey,
        sourceKind: 'pdf',
        sourceLocator: toDemoStaticAssetAbsoluteUrl(sample.storageKey),
        sourceName: sample.title
      },
      inheritedFromParent: false,
      keepImportItem: null,
      pdfPageDimensions: sample.pageSizes.map(([pageWidth, pageHeight], index) => ({ page: index + 1, pageHeight, pageWidth })),
      sourceNodeId: sample.id
    }));
  }
}

export function getDemoSampleChildOrder(): string[] {
  return [
    ...DEMO_SAMPLE_PDFS.map(sample => sample.id),
    ...DEMO_SAMPLE_ARTICLES.map(article => article.id)
  ];
}

export function createDemoSamplesFolderNode(timestamp: string, locale = 'en'): Node {
  return {
    id: DEMO_SAMPLES_NODE_ID,
    parentNodeId: null,
    kind: 'folder',
    title: getDemoSamplesTitle(locale),
    isTitleManual: true,
    manualChildOrder: getDemoSampleChildOrder(),
    content: '',
    openingText: null,
    reveal: null,
    review: null,
    reading: null,
    bodyStatus: 'empty',
    hasContent: false,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

export function createDemoPdfNodes(timestamp: string): Node[] {
  registerDemoPdfSourceDetails(timestamp);
  return DEMO_SAMPLE_PDFS.map((sample) => ({
    id: sample.id,
    parentNodeId: DEMO_SAMPLES_NODE_ID,
    kind: 'topic',
    title: sample.title,
    isTitleManual: true,
    content: buildPdfReaderPlaceholder(`${sample.title}.pdf`),
    openingText: null,
    reveal: null,
    review: null,
    reading: null,
    bodyStatus: 'ready',
    hasContent: true,
    createdAt: timestamp,
    updatedAt: timestamp
  }));
}

export function createDemoSampleNodes(timestamp: string, locale = 'en'): Node[] {
  return [
    createDemoSamplesFolderNode(timestamp, locale),
    ...createDemoPdfNodes(timestamp),
    ...createDemoSampleArticleNodes(DEMO_SAMPLES_NODE_ID, timestamp)
  ];
}
