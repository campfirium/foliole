// Source material for the edge sample library: a long PDF, a Readwise document and a SuperMemo import, each written
// through the production import path. Part of seedSyncEdgeLibrary.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { createDefaultReadwiseReaderConfig } from '../../lib/core/import/readwiseReaderSettings.js';
import type { SuperMemoXmlDraftElement } from '../../lib/core/import/superMemoXmlDraft.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { commitReadwiseApiDocument } from '../import/readwiseApiDocumentCommit.js';
import { buildPreparedImportRecord, toImportPayload } from '../ipc/importSourcePipeline.js';
import { handleSuperMemoImportCommand } from '../ipc/superMemoImportCommands.js';

import { openDatabaseConnection } from './connection.js';
import { runPreparedImport } from './importPipeline.js';
import { longTextPdf } from './longTextPdfTestFixture.js';
import { flushAllDirtyNodeSyncVersions } from './nodeMutations.js';
import { createVersionedNodeSnapshot } from './nodeVersionedMutations.js';
import { loadDesktopReadingResume, pdfResumeOffset, saveDesktopReadingResume } from './readingResume.js';
import { ensureReadwiseSourceModeInitialized } from './readwiseSourceMode.js';

export const SYNC_EDGE_SOURCE_SHAPE = { pdfPages: 200, pdfHighlightPages: [1, 97, 200] } as const;

const IMPORTED_AT = '2026-11-02T00:00:00.000Z';
/** Relative on purpose: the import keeps the path it read from, and the library is committed publicly. */
const PDF_PATH = '.tmp/sync-edge-library-generation/edge-long.pdf';

const pdfLine = (page: number) => `Page ${page - 1} line 0 the quick brown fox jumps over the lazy dog`;

function seedPdf() {
  mkdirSync(path.dirname(PDF_PATH), { recursive: true });
  writeFileSync(PDF_PATH, longTextPdf(SYNC_EDGE_SOURCE_SHAPE.pdfPages), 'latin1');
  const imported = runPreparedImport(buildPreparedImportRecord(
    { filePath: PDF_PATH, kind: 'pdf', sourceName: 'edge-long.pdf' },
    { ...toImportPayload('', 'pdf', 'edge-long.pdf'), importedAt: IMPORTED_AT, sourceTrackingMode: 'untracked',
      targetParentNodeId: 'edge-root' }
  ));
  const nodeId = imported.nodeId;
  if (!nodeId) throw new Error(`edge pdf: ${imported.failureReason}`);
  for (const page of SYNC_EDGE_SOURCE_SHAPE.pdfHighlightPages) {
    const text = pdfLine(page);
    createVersionedNodeSnapshot({ nodeId: `edge-pdf-highlight-${page}`, parentNodeId: nodeId, kind: 'topic',
      title: `PDF page ${page}`, isTitleManual: true, content: text, reveal: null, position: null,
      createdAt: IMPORTED_AT, updatedAt: IMPORTED_AT,
      anchorLink: { id: `edge-pdf-anchor-${page}`, kind: 'highlight', origin: 'imported', pdfMatchText: text,
        locator: { page, x: 0.5, y: 0.04, rects: [{ x: 0.06, y: 0.03, width: 0.5, height: 0.012 }] } } as never });
  }
  flushAllDirtyNodeSyncVersions();
  saveReadingPosition(nodeId);
}

/** Where the reader stopped: page 150, a third of the way down. */
function saveReadingPosition(nodeId: string) {
  const { driver, sqlite } = openDatabaseConnection();
  const attachment = String(sqlite.prepare(`SELECT json_extract(resource.value, '$.storage_key') FROM nodes,
    json_each(nodes.resource_references) resource WHERE nodes.id = ?`).pluck().get(nodeId)).replace(/\.pdf$/u, '');
  const context = loadDesktopReadingResume(driver, nodeId, attachment);
  if (!context) throw new Error('edge pdf: no reading context');
  saveDesktopReadingResume(driver, { context, offset: pdfResumeOffset({ selectionFrom: 150, scrollTop: 333 })!,
    hostName: 'edge-seed-host', updatedAt: IMPORTED_AT });
  if (loadDesktopReadingResume(driver, nodeId, attachment)?.offset == null) throw new Error('edge pdf: position not saved');
}

async function seedReadwise() {
  ensureReadwiseSourceModeInitialized();
  const paragraphs = ['Readwise first paragraph 中文 🌊.', 'Readwise second paragraph about spaced repetition.'];
  const annotation = (remoteId: string, kind: 'highlight' | 'note', content: string, parentRemoteId: string | null) =>
    ({ remoteId, kind, content, contentHash: `${remoteId}-hash`, locatorText: kind === 'highlight' ? content : null,
      parentRemoteId, createdAt: IMPORTED_AT, updatedAt: IMPORTED_AT });
  const result = await commitReadwiseApiDocument({
    config: createDefaultReadwiseReaderConfig(), connectionRef: 'edge-connection', destination: 'inbox',
    document: {
      id: 'edge-readwise-document', category: 'article', title: 'Edge Readwise article', body: paragraphs.join('\n\n'),
      annotations: [annotation('edge-readwise-highlight', 'highlight', 'spaced repetition', null),
        annotation('edge-readwise-note', 'note', 'A note on the highlight 👍🏽', 'edge-readwise-highlight'),
        annotation('edge-readwise-lost', 'highlight', 'text the body does not contain', null)],
      coverImageUrl: null, degradedReason: null, createdAt: IMPORTED_AT, updatedAt: IMPORTED_AT,
      unmatchedAnnotationCount: 0,
      metadata: { author: 'Edge Author', category: 'article', title: 'Edge Readwise article',
        readerUrl: 'https://read.readwise.io/read/edge-readwise-document', sourceUrl: 'https://example.com/edge' }
    }
  });
  if (result.status !== 'imported') throw new Error(`edge readwise: ${result.status}`);
}

async function seedSuperMemo() {
  const reference = '<SuperMemoReference><h5>#SuperMemo Reference:<br># Link: '
    + '<a href="https://example.com/supermemo#section">Source</a></SuperMemoReference>';
  const element: SuperMemoXmlDraftElement = {
    id: 1, parentId: null, children: [], title: 'Edge SuperMemo article', sourceType: 'Topic', ordinal: null,
    bodyOrQuestionHtml: ['<h2>Article</h2><p>SuperMemo body 记忆</p><hr SuperMemo>' + reference], answerHtml: [],
    skippedAudioComponents: 0, learning: null
  };
  const card: SuperMemoXmlDraftElement = { ...element, id: 2, sourceType: 'Item', title: 'Edge SuperMemo card',
    bodyOrQuestionHtml: ['SuperMemo question'], answerHtml: ['SuperMemo answer<br>' + reference],
    learning: { lastRepetition: '10.11.2025', intervalDays: '300', repetitions: '2', lapses: '0', sourceAFactor: null,
      sourceUFactor: null,
      history: [{ date: '10.11.2025', hour: '8', grade: 4, repetition: 2, lapses: 0, raw: 'original grade 4' }] } };
  const args = { elements: [element, card], percent: 0 };
  const preview = await handleSuperMemoImportCommand(NATIVE_COMMANDS.previewSuperMemoImport, args);
  if (!preview || !('rows' in preview)) throw new Error('edge supermemo: no preview');
  const result = await handleSuperMemoImportCommand(NATIVE_COMMANDS.runSuperMemoImport,
    { ...args, previewSignature: preview.previewSignature });
  if (!result || !('imported' in result) || result.imported !== 2) throw new Error(`edge supermemo: ${JSON.stringify(result)}`);
}

export async function seedSourceMaterials() {
  seedPdf();
  await seedReadwise();
  await seedSuperMemo();
  flushAllDirtyNodeSyncVersions();
}
