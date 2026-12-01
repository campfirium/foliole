import type http from 'node:http';

import { FRAMED_SYNC_PROTOCOL_VERSION } from '../../lib/core/sync/framedSyncContract.js';
import { decodeFramedSyncPreamble } from '../../lib/core/sync/framedSyncFraming.js';
import { FRAMED_SYNC_PATH, FRAMED_SYNC_CONTENT_TYPE, FRAMED_SYNC_BODY_SHA256_HEADER,
  FRAMED_SYNC_LIBRARY_EPOCH_HEADER, FRAMED_SYNC_DEVICE_ID_HEADER, FRAMED_SYNC_IDENTITY_PARAMS
} from '../../lib/core/sync/framedSyncHttpContract.js';
import type { FramedSyncPayloadBudget } from '../../lib/core/sync/framedSyncPayloadBudget.js';
import type { FramedSyncSessionContext } from '../../lib/core/sync/framedSyncSession.js';
import { syncWireDeviceId } from '../../lib/platform/syncWireDeviceId.js';
import { appendMainProcessDiagnosticLog } from '../diagnostics/mainProcessDiagnostics.js';

import { beginRequestHttpPhase, requestBodyTiming } from './companionLanRequestTiming.js';
import { authenticateCompanionRequest } from './companionRequestAuth.js';
import { writeDesktopAttachmentPull } from './desktopAttachmentPullHttpWriter.js';
import { withVerifiedFramedHttpBody } from './desktopFramedSyncHttpBody.js';
import { encodeFramedSyncHttpBody, writeDesktopFramedSyncHttpBody } from './desktopFramedSyncHttpWriter.js';
import { spoolDesktopFramedSyncSequence } from './desktopFramedSyncSequenceSpool.js';
import {
  type FramedSyncStreamBody,
  type FramedSyncWireFrame
} from './desktopFramedSyncStream.js';
import { readFramedSyncStreamSequence } from './desktopFramedSyncStreamSequence.js';


export { FRAMED_SYNC_PATH, FRAMED_SYNC_CONTENT_TYPE, FRAMED_SYNC_BODY_SHA256_HEADER,
  FRAMED_SYNC_LIBRARY_EPOCH_HEADER, FRAMED_SYNC_DEVICE_ID_HEADER, framedSyncPathWithIdentity
} from '../../lib/core/sync/framedSyncHttpContract.js';
export { writeError as writeFramedSyncError };

type Authenticator = typeof authenticateCompanionRequest;
type AuthenticatedContext = Omit<FramedSyncSessionContext, 'sessionId'>;

type FramedPostArgs = {
  authenticate?: Authenticator;
  payloadBudget?: FramedSyncPayloadBudget | undefined;
  localIdentity: Readonly<{ deviceId: string; libraryEpoch: string }>;
  onStream: (input: Readonly<{
    consumePull: (stream: FramedSyncStreamBody, signal?: AbortSignal, snapshot?: true) => Promise<void>;
    context: AuthenticatedContext;
    stream: FramedSyncStreamBody<FramedSyncWireFrame>;
  }>) => Promise<FramedSyncStreamBody | void>;
  request: http.IncomingMessage;
  response: http.ServerResponse;
  onProgress?: () => void;
};

export async function handleCompanionLanFramedSyncPost(args: FramedPostArgs) {
  const { request, response } = args;
  if (request.method !== 'POST' || pathname(request) !== FRAMED_SYNC_PATH) {
    writeError(response, 404, 'framed_sync_route_not_found');
    return;
  }
  if (!hasContentType(request, FRAMED_SYNC_CONTENT_TYPE)) {
    writeError(response, 415, 'framed_sync_content_type_required');
    return;
  }
  const context = authenticateContext(args);
  if (!context) return;
  const contentLength = readHeader(request, 'content-length');
  const verified = beginRequestHttpPhase(response, 'body_verification');
  try {
    await withVerifiedFramedHttpBody({
      body: progressBytes(request, args.onProgress),
      payloadBudget: args.payloadBudget,
      onTiming: requestBodyTiming(response),
      expectedSha256: readHeader(request, FRAMED_SYNC_BODY_SHA256_HEADER)!,
      ...(contentLength === null ? {} : { contentLength })
    }, async body => {
      verified();
      await respondToVerifiedBody(args, context, body);
    });
  } catch (error) {
    verified();
    handleResponseError(response, error);
  }
}

async function respondToVerifiedBody(args: FramedPostArgs, context: AuthenticatedContext,
  body: AsyncIterable<Uint8Array>) {
  const { response } = args;
  const decoded = beginRequestHttpPhase(response, 'request_decode');
  const units = readFramedSyncStreamSequence(body, args.payloadBudget);
  const first = await units.next().finally(decoded);
  if (first.done) throw new Error('framed_sync_preamble_truncated');
  const lane = decodeFramedSyncPreamble(first.value.preamble).contextKind === 'transfer' ? 'receipt' : 'payload';
  const handle = async (stream: FramedSyncStreamBody<FramedSyncWireFrame>) => {
    const handled = beginRequestHttpPhase(response, 'business_handler');
    try { return await args.onStream({ context, stream, consumePull: async (reply, signal, snapshot) => {
      if (!(await units.next()).done) throw new Error('attachment_request_tail_invalid');
      await writeDesktopAttachmentPull({ response, stream: reply, signal,
        localIdentity: args.localIdentity, payloadBudget: snapshot ? undefined : args.payloadBudget, onProgress: args.onProgress });
    } }); } finally { handled(); }
  };
  const reply = await (async () => {
    try {
      const firstReply = await handle(first.value);
      if (!firstReply) return;
      const spooled = beginRequestHttpPhase(response, 'response_spool_inclusive');
      return await spoolDesktopFramedSyncSequence({ lane, payloadBudget: args.payloadBudget,
        bodies: (async function* () {
          yield firstReply;
          for await (const stream of units) {
            const next = await handle(stream);
            if (!next) throw new Error('framed_sync_response_missing');
            yield next;
          }
        })()
      }).finally(spooled);
    } finally { await units.return(undefined); }
  })();
  if (!reply) return;
  const sent = beginRequestHttpPhase(response, 'response_send');
  try {
    response.writeHead(200, {
      'Content-Type': FRAMED_SYNC_CONTENT_TYPE,
      [FRAMED_SYNC_DEVICE_ID_HEADER]: syncWireDeviceId(args.localIdentity.deviceId),
      [FRAMED_SYNC_LIBRARY_EPOCH_HEADER]: args.localIdentity.libraryEpoch
    });
    await writeDesktopFramedSyncHttpBody(response, progressBytes(encodeFramedSyncHttpBody(reply), args.onProgress));
  } finally { sent(); }
}

function handleResponseError(response: http.ServerResponse, error: unknown) {
    if (response.headersSent) {
      appendMainProcessDiagnosticLog('companion_framed_response_failed', { error });
      response.destroy(error instanceof Error ? error : undefined);
      return;
    }
    const message = error instanceof Error ? error.message : 'framed_sync_request_invalid';
    appendMainProcessDiagnosticLog('companion_framed_request_failed', { error });
    writeError(response, message === 'invalid_signature' ? 401 : message === 'wire_frame_limit_exceeded' ? 413 : 400, message);
}

async function* progressBytes(source: AsyncIterable<Uint8Array>, onProgress?: () => void) {
  for await (const bytes of source) { onProgress?.(); yield bytes; }
}

function authenticateContext(args: {
  authenticate?: Authenticator;
  localIdentity: Readonly<{ deviceId: string; libraryEpoch: string }>;
  request: http.IncomingMessage;
  response: http.ServerResponse;
}): AuthenticatedContext | null {
  const { request, response } = args;
  const identity = readIdentity(new URL(request.url ?? '/', 'http://127.0.0.1'));
  const groupId = readHeader(request, 'x-sync-group-id');
  const bodySha256 = readHeader(request, FRAMED_SYNC_BODY_SHA256_HEADER);
  if (!identity || !groupId) {
    writeError(response, 400, 'framed_sync_identity_context_required');
    return null;
  }
  if (!bodySha256) {
    writeError(response, 401, 'missing_headers');
    return null;
  }
  if (!/^[0-9a-f]{64}$/u.test(bodySha256)) {
    writeError(response, 401, 'invalid_signature');
    return null;
  }
  if (identity.responderDeviceId !== syncWireDeviceId(args.localIdentity.deviceId) ||
      identity.responderLibraryEpoch !== args.localIdentity.libraryEpoch) {
    writeError(response, 409, 'framed_sync_responder_identity_mismatch');
    return null;
  }
  const auth = (args.authenticate ?? authenticateCompanionRequest)({
    bodySha256,
    request,
    requireMemberState: true
  });
  if (!auth.ok) {
    writeError(response, auth.status_code, auth.error);
    return null;
  }
  if (identity.initiatorDeviceId !== syncWireDeviceId(auth.device_id)) {
    writeError(response, 401, 'framed_sync_initiator_identity_mismatch');
    return null;
  }
  return {
    groupId,
    initiatorDeviceId: auth.device_id,
    initiatorLibraryEpoch: identity.initiatorLibraryEpoch,
    protocolVersion: FRAMED_SYNC_PROTOCOL_VERSION,
    responderDeviceId: args.localIdentity.deviceId,
    responderLibraryEpoch: args.localIdentity.libraryEpoch
  };
}


function pathname(request: http.IncomingMessage) {
  return new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
}

function hasContentType(request: http.IncomingMessage, expected: string) {
  const value = readHeader(request, 'content-type');
  return value?.split(';', 1)[0]?.trim().toLowerCase() === expected;
}

function readIdentity(url: URL) {
  const read = (name: string) => url.searchParams.get(name)?.trim() || null;
  const initiatorDeviceId = read(FRAMED_SYNC_IDENTITY_PARAMS.initiatorDeviceId);
  const initiatorLibraryEpoch = read(FRAMED_SYNC_IDENTITY_PARAMS.initiatorLibraryEpoch);
  const responderDeviceId = read(FRAMED_SYNC_IDENTITY_PARAMS.responderDeviceId);
  const responderLibraryEpoch = read(FRAMED_SYNC_IDENTITY_PARAMS.responderLibraryEpoch);
  if (!initiatorDeviceId || !initiatorLibraryEpoch || !responderDeviceId ||
      !responderLibraryEpoch) return null;
  return { initiatorDeviceId, initiatorLibraryEpoch, responderDeviceId, responderLibraryEpoch };
}

function readHeader(request: http.IncomingMessage, name: string) {
  const value = request.headers[name];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function writeError(response: http.ServerResponse, statusCode: number, error: string) {
  const body = Buffer.from(JSON.stringify({ error }));
  response.writeHead(statusCode, {
    'Content-Length': body.byteLength,
    'Content-Type': 'application/json; charset=utf-8'
  });
  response.end(body);
}
