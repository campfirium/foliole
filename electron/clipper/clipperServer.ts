import http from 'node:http';

import { canonicalWebLinkSource } from '../../lib/core/import/webLinkLibraryMatch.js';
import { REMOTE_WEB_PAGE_MAX_BYTES } from '../../lib/platform/remoteImageResourceContract.js';
import { readPublicPageUrl } from '../import/publicPageUrl.js';

import type { ClipperConnectionAnswer } from './clipperConnectionRequests.js';
import type { ClipOutcome, ClippedPage } from './clipperPageImport.js';

export const CLIPPER_PATHS = {
  connections: '/clipper/v1/connections',
  pages: '/clipper/v1/pages',
  status: '/clipper/v1/status'
} as const;

const SMALL_BODY_MAX_BYTES = 4096;
const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;

export interface ClipperServerOptions {
  connect: (origin: string, browser: 'Chrome' | 'Edge', requestId: string | null) => ClipperConnectionAnswer;
  importPage: (page: ClippedPage) => Promise<ClipOutcome>;
  instance: string;
  isAuthorized: (origin: string, authorization: string | undefined) => boolean;
}

function sendJson(response: http.ServerResponse, status: number, payload: object) {
  // A kept connection would break the first request after the setting is turned off and on.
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

function readPage(body: string): ClippedPage | null {
  const { html, save_copy: saveCopy, url } = readFields(body) ?? {};
  if (typeof html !== 'string' || !html.trim() || typeof url !== 'string' || !readPublicPageUrl(url)) return null;
  return { html, saveCopy: saveCopy === true, url };
}

/** A second click while the page is still being saved waits for the first one. */
function createImportOnce(importPage: ClipperServerOptions['importPage']) {
  const running = new Map<string, Promise<ClipOutcome>>();
  return (page: ClippedPage) => {
    const key = `${page.saveCopy ? 'copy' : 'page'} ${canonicalWebLinkSource(page.url)}`;
    const started = running.get(key);
    if (started) return started;
    const task = importPage(page).finally(() => running.delete(key));
    running.set(key, task);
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
    const browser = /\bEdg\//.test(request.headers['user-agent'] ?? '') ? 'Edge' : 'Chrome';
    sendJson(response, 200, options.connect(origin, browser, typeof requestId === 'string' ? requestId : null));
  };

  const save = async (origin: string, request: http.IncomingMessage, response: http.ServerResponse) => {
    if (!options.isAuthorized(origin, request.headers.authorization)) return sendJson(response, 401, { error: 'unauthorized' });
    const body = await readBody(request, REMOTE_WEB_PAGE_MAX_BYTES);
    if (body === null) return sendJson(response, 413, { error: 'page_too_large' });
    const page = readPage(body);
    if (!page) return sendJson(response, 400, { error: 'invalid_request' });
    return sendJson(response, 200, await importOnce(page));
  };

  const handle = async (request: http.IncomingMessage, response: http.ServerResponse) => {
    const { origin } = request.headers;
    if (!origin || !EXTENSION_ORIGIN.test(origin)) return sendJson(response, 403, { error: 'forbidden_origin' });
    if (request.method !== 'POST') return sendJson(response, 404, { error: 'not_found' });
    if (request.url === CLIPPER_PATHS.status) return sendJson(response, 200, { app: 'foliole', instance: options.instance });
    if (request.url === CLIPPER_PATHS.connections) return connect(origin, request, response);
    if (request.url === CLIPPER_PATHS.pages) return save(origin, request, response);
    return sendJson(response, 404, { error: 'not_found' });
  };

  return http.createServer((request, response) => {
    void handle(request, response).catch((error) => {
      console.warn('[clipper] page could not be saved', error);
      sendJson(response, 500, { error: 'internal_error' });
    });
  });
}
