// @vitest-environment node

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-pdf-import-inbox-tests';

vi.mock('electron', () => ({
  nativeTheme: { on: vi.fn(), shouldUseDarkColors: false, themeSource: 'system' },
  shell: {
    trashItem: vi.fn(async (filePath: string) => {
      await fs.rm(filePath, { force: true, recursive: true });
    })
  },
  systemPreferences: { subscribeNotification: vi.fn() }
}));

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

vi.mock('../database/pdfIndexingTaskQueue.js', () => ({
  submitPdfIndexingTask: (attachmentId: string) => ({
    cancel: () => undefined,
    id: `pdf-indexing:${attachmentId}`,
    promise: Promise.resolve()
  })
}));

import { buildAttachmentAssetUrl } from '../attachments/attachmentAssetUrl.js';
import { resolveAttachmentFile } from '../attachments/resourceResolver.js';
import { loadAttachmentResourceDescription } from '../database/attachmentResourceDescription.js';
import { listNodeAttachments } from '../database/attachments.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { runPreparedImport } from '../database/importPipeline.js';
import { initializeDatabase } from '../database/migrate.js';

import { runManagedInboxImport } from './importDirectory.js';
import { loadPreparedImportRecord, resolveSingleFileImportSource } from './importSourcePipeline.js';
import { toNativeNodeSourceDetails } from './nodeSourceDetailsPayload.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-pdf-import-inbox-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
});

async function writePdf(fileName: string) {
  const filePath = path.join(tempRoot, fileName);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, Buffer.from(`%PDF-1.4\n% ${fileName}\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n`));
  return filePath;
}

function readImportedNode(nodeId: string) {
  return openDatabaseConnection().sqlite
    .prepare('SELECT parent_id, title FROM nodes WHERE id = ?')
    .get(nodeId) as { parent_id: string | null; title: string } | undefined;
}

function readImportRun(importId: string) {
  return openDatabaseConnection().sqlite
    .prepare('SELECT source_kind, source_locator, source_name, result_status, degraded_reason FROM import_runs WHERE id = ?')
    .get(importId) as {
      degraded_reason: string | null;
      result_status: 'degraded' | 'failed' | 'imported';
      source_kind: 'epub' | 'html' | 'markdown' | 'pdf' | 'text';
      source_locator: string;
      source_name: string;
    };
}

async function readPdfOpenDetails(nodeId: string) {
  const details = await toNativeNodeSourceDetails(nodeId);
  return details?.import_source
    ? {
        source_kind: details.import_source.source_kind,
        source_locator: details.import_source.source_locator,
        source_name: details.import_source.source_name
      }
    : null;
}

async function resolvePdfAttachmentAssetUrl(attachmentId: string) {
  const description = await loadAttachmentResourceDescription(`${attachmentId}.pdf`);
  if (!description) throw new Error('Expected imported attachment description');
  const resolved = await resolveAttachmentFile(description.storageKey);
  expect(resolved.status).toBe('ready');
  return buildAttachmentAssetUrl(description);
}

async function expectPdfImportChain(options: {
  expectedTitle: string;
  importId: string;
  nodeId: string;
  sourceLocator: string;
  sourceName: string;
}) {
  expect(readImportedNode(options.nodeId)).toEqual({ parent_id: 'special-inbox', title: options.expectedTitle });
  expect(readImportRun(options.importId)).toEqual({
    degraded_reason: null,
    result_status: 'imported',
    source_kind: 'pdf',
    source_locator: options.sourceLocator,
    source_name: options.sourceName
  });

  const pdfAttachment = listNodeAttachments(options.nodeId)[0];
  expect(pdfAttachment).toEqual(
    expect.objectContaining({
      role: 'reference',
      attachment: expect.objectContaining({ mimeType: 'application/pdf', originalName: options.sourceName })
    })
  );
  expect(await readPdfOpenDetails(options.nodeId)).toEqual({
    source_kind: 'pdf',
    source_locator: await resolvePdfAttachmentAssetUrl(pdfAttachment?.attachmentId as string),
    source_name: options.sourceName
  });
  expect(openDatabaseConnection().sqlite
    .prepare(`SELECT COUNT(*) AS count FROM nodes owner, json_each(owner.resource_references) resource
      WHERE owner.id = ? AND json_extract(resource.value, '$.storage_key') = ?`)
    .get(options.nodeId, `${pdfAttachment?.attachmentId}.pdf`)).toEqual({ count: 1 });
  expect(openDatabaseConnection().sqlite
    .prepare("SELECT COUNT(*) AS count FROM sync_object_state WHERE object_type = 'node' AND object_id = ?")
    .get(options.nodeId)).toEqual({ count: 1 });
}

it('imports pdf dropped into the managed inbox and keeps node/import/opening chain valid', async () => {
  const managedRoot = path.join(tempRoot, 'managed-inbox');
  const filePath = await writePdf(path.join('managed-inbox', 'dropped.pdf'));

  const result = await runManagedInboxImport(managedRoot);
  const importedEntry = result.entries[0];

  expect(result).toEqual(expect.objectContaining({ consumed_count: 1, discovered_count: 1, failed_count: 0, imported_count: 1 }));
  expect(importedEntry).toEqual(
    expect.objectContaining({ result_status: 'imported', source_kind: 'pdf', source_name: 'dropped.pdf' })
  );
  await expectPdfImportChain({
    expectedTitle: 'dropped',
    importId: importedEntry?.import_id as string,
    nodeId: importedEntry?.node_id as string,
    sourceLocator: filePath,
    sourceName: 'dropped.pdf'
  });
  await expect(fs.stat(filePath)).rejects.toThrow();
});

it('reopens the same pdf from attachments after the original file is removed and the app restarts', async () => {
  const filePath = await writePdf(path.join('manual-import', 'restart-proof.pdf'));

  const imported = runPreparedImport(
    await loadPreparedImportRecord(resolveSingleFileImportSource(filePath), {
      highlightPolicy: 'reference_only',
      importedAt: '2026-04-01T12:24:00.000Z',
      sourceTrackingMode: 'untracked',
      titleStrategy: 'file_name'
    })
  );

  const pdfAttachment = listNodeAttachments(imported.nodeId as string)[0];
  const linkedBeforeRestart = await readPdfOpenDetails(imported.nodeId as string);
  expect(linkedBeforeRestart).toEqual({
    source_kind: 'pdf',
    source_locator: await resolvePdfAttachmentAssetUrl(pdfAttachment?.attachmentId as string),
    source_name: 'restart-proof.pdf'
  });

  await fs.rm(filePath, { force: true });
  closeDatabaseConnection();
  initializeDatabase();

  const linkedAfterRestart = await readPdfOpenDetails(imported.nodeId as string);
  expect(linkedAfterRestart).toEqual(linkedBeforeRestart);
});

it('imports pdf through manual import and keeps node/import/opening chain valid', async () => {
  const filePath = await writePdf(path.join('manual-import', 'same-path.pdf'));

  const manualImport = runPreparedImport(
    await loadPreparedImportRecord(resolveSingleFileImportSource(filePath), {
      highlightPolicy: 'reference_only',
      importedAt: '2026-04-01T12:20:00.000Z',
      sourceTrackingMode: 'untracked',
      titleStrategy: 'file_name'
    })
  );
  await expectPdfImportChain({
    expectedTitle: 'same-path',
    importId: manualImport.importId,
    nodeId: manualImport.nodeId as string,
    sourceLocator: filePath,
    sourceName: 'same-path.pdf'
  });
});

it('copies a large PDF into attachments piece by piece under its whole-file hash, and reuses it on a second import', async () => {
  const filePath = path.join(tempRoot, 'large.pdf');
  const body = Buffer.alloc(9 * 1024 * 1024 + 123, 7);
  body.write('%PDF-1.4\n');
  await fs.writeFile(filePath, body);
  const options = { highlightPolicy: 'reference_only' as const, importedAt: '2026-04-01T12:20:00.000Z',
    sourceTrackingMode: 'untracked' as const, titleStrategy: 'file_name' as const };
  const first = runPreparedImport(await loadPreparedImportRecord(resolveSingleFileImportSource(filePath), options));
  const hash = createHash('sha256').update(body).digest('hex');
  expect(listNodeAttachments(first.nodeId as string)[0]?.attachmentId).toBe(hash);
  const stored = await resolveAttachmentFile(`${hash}.pdf`);
  if (stored.status !== 'ready') throw new Error('Expected the stored original');
  expect(createHash('sha256').update(await fs.readFile(stored.filePath)).digest('hex')).toBe(hash);
  const second = runPreparedImport(await loadPreparedImportRecord(resolveSingleFileImportSource(filePath),
    { ...options, importedAt: '2026-04-01T12:21:00.000Z' }));
  expect(listNodeAttachments(second.nodeId as string)[0]?.attachmentId).toBe(hash);
  expect(await fs.readdir(path.dirname(stored.filePath))).toEqual([`${hash}.pdf`]);
});
