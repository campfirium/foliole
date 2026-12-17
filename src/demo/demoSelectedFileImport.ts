import { isZipImportName } from '../../lib/core/import/zipImportEntries';
import { parseCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource';
import { invalidateAttachmentResourceResolution } from '../shared/platform/attachmentResources';
import { SelectedImportCancelled, type ChooseEpubSplit } from '../shared/platform/import/selectedEpubImport';
import { prepareSelectedTextImport, type PreparedSelectedFileImport, type SelectedImportFile } from '../shared/platform/import/selectedImportFile';
import { readWholeSelectedPdf } from '../shared/platform/import/selectedPdfImport';
import { prepareSelectedZipImport, type SelectedZipImport } from '../shared/platform/import/selectedZipImport';
import { getDemoAttachmentStore } from '../shared/platform/runtime/demoAttachmentStore';
import type { WorkspacePersistedState, WorkspaceState } from '../store/workspaceStore';
import { partializeWorkspaceState } from '../store/workspaceStorePersistConfig';

import { applyDemoImportItems, type DemoImportItem } from './demoSelectedFileImportNodes';

export interface DemoImportFile { storageKey: string; read(): Promise<Uint8Array> }
/** Everything one selected file brings: the topics to create and the binaries they point at. */
export interface DemoImportPlan { items: DemoImportItem[]; files: DemoImportFile[] }
export interface DemoSelectedImportResult { cancelledCount: number; error: string | null; failedCount: number; importedCount: number; tooLargeCount: number }

const toFile = (file: { storageKey: string; bytes: Uint8Array }): DemoImportFile => ({ storageKey: file.storageKey, read: async () => file.bytes });

function planFromPrepared(prepared: PreparedSelectedFileImport, fileName: string): DemoImportPlan {
  const { pdfSource } = prepared;
  const files = pdfSource ? [{ storageKey: pdfSource.storageKey, read: () => readWholeSelectedPdf(pdfSource) }]
    : (prepared.epubBook?.files ?? prepared.inlineImageFiles ?? []).map(toFile);
  const resources = prepared.pdfSource
    ? [{ storage_key: prepared.pdfSource.storageKey, original_name: fileName, role: 'reference' as const }]
    : prepared.epubBook?.resources ?? prepared.localizedImageResources ?? [];
  return {
    files,
    items: [{ prepared, resources, ...(prepared.epubBook ? { chapters: prepared.epubBook.chapters } : {}),
      ...(prepared.epubReleaseMode ? { epubReleaseMode: prepared.epubReleaseMode } : {}) }]
  };
}

function planFromZip(zip: SelectedZipImport): DemoImportPlan {
  return { files: zip.files, items: zip.notes.map(note => ({ prepared: note.prepared, resources: note.resources })) };
}

export async function prepareDemoImportPlan(file: SelectedImportFile, signal?: AbortSignal, chooseEpubSplit?: ChooseEpubSplit) {
  if (isZipImportName(file.name)) return planFromZip(await prepareSelectedZipImport(file, signal));
  return planFromPrepared(await prepareSelectedTextImport(file, signal, chooseEpubSplit), file.name);
}

async function writeDemoImportFiles(files: DemoImportFile[]) {
  for (const file of files) {
    const mimeType = parseCanonicalAttachmentStorageKey(file.storageKey)?.mimeType;
    if (!mimeType || !(await getDemoAttachmentStore().put(file.storageKey, await file.read(), mimeType))) {
      throw new Error('The Demo could not store an imported attachment.');
    }
    invalidateAttachmentResourceResolution(file.storageKey);
  }
}

/**
 * Budget for the persisted workspace snapshot, counted in UTF-16 code units of its JSON (what `String.length` reports).
 * Browsers cap localStorage by code units, so this is the unit that matters; attachments live in the attachment store
 * and do not count. About 4M units stays clear of the usual 5M-unit quota.
 */
export const DEMO_SNAPSHOT_BUDGET = 4_000_000;

/** Thrown before anything is written when an import would push the persisted snapshot over the budget. */
export class DemoImportTooLarge extends Error {
  constructor() { super('The import would make the Demo workspace too large.'); this.name = 'DemoImportTooLarge'; }
}

function measureSnapshot(state: WorkspacePersistedState) {
  return JSON.stringify(partializeWorkspaceState(state as WorkspaceState)).length;
}

export interface DemoImportHost {
  chooseEpubSplit?: ChooseEpubSplit;
  getState(): WorkspacePersistedState;
  nowIso(): string;
  setState(state: WorkspacePersistedState): void;
  signal?: AbortSignal;
}

async function importOneFile(file: SelectedImportFile, host: DemoImportHost) {
  const plan = await prepareDemoImportPlan(file, host.signal, host.chooseEpubSplit);
  // The plan is fully prepared; the attachment store and workspace are still untouched, so throwing rejects the
  // whole file with nothing to undo.
  const next = applyDemoImportItems(host.getState(), plan.items, host.nowIso());
  if (measureSnapshot(next) > DEMO_SNAPSHOT_BUDGET) throw new DemoImportTooLarge();
  await writeDemoImportFiles(plan.files);
  host.setState(next);
}

/** Files are imported one after another; a cancelled or failed file writes nothing and does not stop the next. */
export async function importDemoSelectedFiles(files: readonly SelectedImportFile[], host: DemoImportHost): Promise<DemoSelectedImportResult> {
  const result: DemoSelectedImportResult = { cancelledCount: 0, error: null, failedCount: 0, importedCount: 0, tooLargeCount: 0 };
  for (const file of files) {
    try {
      await importOneFile(file, host);
      result.importedCount += 1;
    } catch (error) {
      if (error instanceof SelectedImportCancelled) { result.cancelledCount += 1; continue; }
      if (error instanceof DemoImportTooLarge) { result.tooLargeCount += 1; continue; }
      result.failedCount += 1;
      result.error ??= error instanceof Error ? error.message : 'The file could not be imported.';
    }
  }
  return result;
}
