import http from 'node:http';

import type { PageSelection } from '../../lib/core/import/pageSelectionLocator.js';
import { canonicalWebLinkSource } from '../../lib/core/import/webLinkLibraryMatch.js';
import { buildNodeLink } from '../../lib/platform/nodeLink.js';
import { REMOTE_WEB_PAGE_MAX_BYTES } from '../../lib/platform/remoteImageResourceContract.js';
import { readPublicPageUrl } from '../import/publicPageUrl.js';

import type { ClipperConnectionAnswer } from './clipperConnectionRequests.js';
import type { CopyOutcome } from './clipperPageCopy.js';
import type { ClipOutcome, ClippedPage } from './clipperPageImport.js';

export const CLIPPER_PATHS = {
  connections: '/clipper/v1/connections',
  copies: '/clipper/v1/copies',
  opens: '/clipper/v1/opens',
  pages: '/clipper/v1/pages',
  repairs: '/clipper/v1/repairs',
  status: '/clipper/v1/status'
} as const;

const SMALL_BODY_MAX_BYTES = 4096;
/** Chrome and Edge name the extension itself; Firefox gives it a random address in each browser it is installed in. */
const EXTENSION_ORIGIN = /^(?:chrome-extension:\/\/[a-p]{32}|moz-extension:\/\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

export interface ClipperServerOptions {
  connect: (origin: string, requestId: string | null) => ClipperConnectionAnswer;
  /** Reads the page's text without saving anything. */
  copyPage: (page: ClippedPage) => Promise<CopyOutcome>;
  importPage: (page: ClippedPage) => Promise<ClipOutcome>;
  instance: string;
  isAuthorized: (origin: string, authorization: string | undefined) => boolean;
  /** Shows an article in Foliole, which comes to the front. */
  openArticle: (nodeId: string) => void;
  /** Keeps the page for an agent and opens the repair in Foliole. */
  repairPage: (page: ClippedPage) => void;
}

function sendJson(response: http.ServerResponse, status: number, payload: object) {
  // A kept connection would break the first request after Foliole restarts.
  response.writeHead(status, { Connection: 'close', 'Content-Type': 'application/json; charset=utf-8' });
  response.end(`${JSON.stringify(payload)}\n`);
}

/** The request body, or null once it passes the limit. */
async function readBody(request: http.IncomingMessage, maxBytes: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function readFields(body: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(body) as unknown;
    return value && typeof value === 'object' ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function readSelection(value: unknown): PageSelection | null {
  const { context, text } = (value ?? {}) as Record<string, unknown>;
  if (typeof text !== 'string' || !text.trim()) return null;
  return { context: typeof context === 'string' ? context.trim() : '', text: text.trim() };
}

function readPage(body: string): ClippedPage | null {
  const { html, restore, save_copy: saveCopy, selection: sentSelection, update, url } = readFields(body) ?? {};
  if (typeof html !== 'string' || !html.trim() || typeof url !== 'string' || !readPublicPageUrl(url)) return null;
  const selection = readSelection(sentSelection);
  return { html, restore: restore === true, saveCopy: saveCopy === true, update: update === true, url, ...(selection ? { selection } : {}) };
}

/**
 * One page is saved by one request at a time, so clicking twice cannot make two articles. The same request again
 * shares the first one's answer; one with other selected text runs after it.
 */
function createImportOnce(importPage: ClipperServerOptions['importPage']) {
  const running = new Map<string, Promise<ClipOutcome>>();
  const lastBySource = new Map<string, Promise<ClipOutcome>>();
  return (page: ClippedPage) => {
    const source = canonicalWebLinkSource(page.url);
    const key = JSON.stringify([source, page.restore, page.saveCopy, page.update, page.selection?.text ?? '']);
    const started = running.get(key);
    if (started) return started;
    const before = lastBySource.get(source)?.catch(() => undefined);
    const task = (before ? before.then(() => importPage(page)) : importPage(page)).finally(() => {
      running.delete(key);
      if (lastBySource.get(source) === task) lastBySource.delete(source);
    });
    running.set(key, task);
    lastBySource.set(source, task);
    return task;
  };
}

/**
 * Serves browser extensions on this computer. The browser sets `Origin` itself, so a web page can never pass as an
 * extension, and no answer carries a cross-origin permission a page could read it with.
 */
export function createClipperHttpServer(options: ClipperServerOptions) {
  const importOnce = createImportOnce(options.importPage);

  const connect = async (origin: string, request: http.IncomingMessage, response: http.ServerResponse) => {
    const body = await readBody(request, SMALL_BODY_MAX_BYTES);
    const requestId = body === null ? null : readFields(body)?.request_id;
    sendJson(response, 200, options.connect(origin, typeof requestId === 'string' ? requestId : null));
  };

  const open = async (origin: string, request: http.IncomingMessage, response: http.ServerResponse) => {
    if (!options.isAuthorized(origin, request.headers.authorization)) return sendJson(response, 401, { error: 'unauthorized' });
    const body = await readBody(request, SMALL_BODY_MAX_BYTES);
    const nodeId = body === null ? null : readFields(body)?.node_id;
    if (typeof nodeId !== 'string' || !buildNodeLink(nodeId)) return sendJson(response, 400, { error: 'invalid_request' });
    options.openArticle(nodeId);
    return sendJson(response, 200, { status: 'opened' });
  };

  const receivePage = async (
    origin: string, request: http.IncomingMessage, response: http.ServerResponse, use: (page: ClippedPage) => object | Promise<object>
  ) => {
    if (!options.isAuthorized(origin, request.headers.authorization)) return sendJson(response, 401, { error: 'unauthorized' });
    const body = await readBody(request, REMOTE_WEB_PAGE_MAX_BYTES);
    if (body === null) return sendJson(response, 413, { error: 'page_too_large' });
    const page = readPage(body);
    if (!page) return sendJson(response, 400, { error: 'invalid_request' });
    return sendJson(response, 200, await use(page));
  };

  const repair = (page: ClippedPage) => {
    options.repairPage(page);
    return { status: 'repair_opened' };
  };

  const handle = async (request: http.IncomingMessage, response: http.ServerResponse) => {
    const { origin } = request.headers;
    if (!origin || !EXTENSION_ORIGIN.test(origin)) return sendJson(response, 403, { error: 'forbidden_origin' });
    if (request.method !== 'POST') return sendJson(response, 404, { error: 'not_found' });
    if (request.url === CLIPPER_PATHS.status) return sendJson(response, 200, { app: 'foliole', instance: options.instance });
    if (request.url === CLIPPER_PATHS.connections) return connect(origin, request, response);
    if (request.url === CLIPPER_PATHS.opens) return open(origin, request, response);
    if (request.url === CLIPPER_PATHS.pages) return receivePage(origin, request, response, importOnce);
    if (request.url === CLIPPER_PATHS.copies) return receivePage(origin, request, response, options.copyPage);
    if (request.url === CLIPPER_PATHS.repairs) return receivePage(origin, request, response, repair);
    return sendJson(response, 404, { error: 'not_found' });
  };

  return http.createServer((request, response) => {
    void handle(request, response).catch((error) => {
      console.warn('[clipper] request failed', error);
      sendJson(response, 500, { error: 'internal_error' });
    });
  });
}
