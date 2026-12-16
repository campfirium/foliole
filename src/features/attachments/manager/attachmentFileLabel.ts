import { getDocument, GlobalWorkerOptions, version } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { resolveRuntimeAttachmentResource } from '../../../shared/platform/attachmentResources';
import { PDF_DOCUMENT_OPTIONS } from '../../../shared/platform/runtime/pdfDocumentOptions';
import { configurePdfTextWorker } from '../../../shared/platform/runtime/pdfTextWorkerUrl';

/** What an unreferenced file shows instead of its hash: a PDF's own title or page count, an image's pixel size. */
export type AttachmentFileLabel =
  | { kind: 'pdf'; pages: number; title: string | null }
  | { height: number; kind: 'image'; url: string; width: number }
  | { kind: 'pdfText' }
  | { kind: 'unknown' };

export function isPdfKey(storageKey: string) {
  return storageKey.toLowerCase().endsWith('.pdf');
}

async function attachmentUrl(storageKey: string) {
  const resolution = await resolveRuntimeAttachmentResource(`asset://${storageKey}`);
  return resolution?.status === 'ready' ? resolution.resource_url ?? null : null;
}

async function pdfLabel(url: string): Promise<AttachmentFileLabel> {
  configurePdfTextWorker({ GlobalWorkerOptions, version });
  const task = getDocument({ ...PDF_DOCUMENT_OPTIONS, disableAutoFetch: true, url });
  try {
    const document = await task.promise;
    const { info } = await document.getMetadata();
    const title = (info as { Title?: unknown }).Title;
    return { kind: 'pdf', pages: document.numPages, title: typeof title === 'string' && title.trim() ? title.trim() : null };
  } finally {
    await task.destroy();
  }
}

function imageLabel(url: string) {
  return new Promise<AttachmentFileLabel>((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ height: image.naturalHeight, kind: 'image', url, width: image.naturalWidth });
    image.onerror = () => resolve({ kind: 'unknown' });
    image.src = url;
  });
}

const labels = new Map<string, Promise<AttachmentFileLabel>>();
const settled = new Map<string, AttachmentFileLabel>();
const waiting: Array<() => void> = [];
let running = 0;
const MAX_RUNNING = 2;

function nextSlot() {
  if (running < MAX_RUNNING) { running += 1; return Promise.resolve(); }
  return new Promise<void>((resolve) => waiting.push(resolve));
}

function releaseSlot() {
  const next = waiting.shift();
  if (next) next(); else running -= 1;
}

/** Rows ask as they scroll into view; a label is read once and at most two files are open at a time. */
export function loadAttachmentFileLabel(storageKey: string) {
  let label = labels.get(storageKey);
  if (!label) {
    label = nextSlot().then(() => readAttachmentFileLabel(storageKey)).finally(releaseSlot)
      .then((value) => { settled.set(storageKey, value); return value; });
    labels.set(storageKey, label);
  }
  return label;
}

export function cachedAttachmentFileLabel(storageKey: string) {
  return settled.get(storageKey);
}

/** Library files only; a trashed file is outside the attachment protocol and keeps its plain name. */
export async function readAttachmentFileLabel(storageKey: string): Promise<AttachmentFileLabel> {
  if (storageKey.toLowerCase().endsWith('.pdftext')) return { kind: 'pdfText' };
  const url = await attachmentUrl(storageKey).catch(() => null);
  if (!url) return { kind: 'unknown' };
  return isPdfKey(storageKey) ? pdfLabel(url).catch((): AttachmentFileLabel => ({ kind: 'unknown' })) : imageLabel(url);
}
