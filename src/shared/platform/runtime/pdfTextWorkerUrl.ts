import { resolvePdfJsResourceUrl } from './pdfDocumentOptions';

export function configurePdfTextWorker(pdfjs: { version: string; GlobalWorkerOptions: { workerSrc: string } }) {
  const workerUrl = resolvePdfJsResourceUrl('pdf-text-worker.mjs');
  workerUrl.searchParams.set('v', pdfjs.version);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl.toString();
}
