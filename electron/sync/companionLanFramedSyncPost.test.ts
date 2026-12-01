import { createHash } from 'node:crypto';
import http from 'node:http';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  FRAMED_SYNC_LIMITS,
  FRAMED_SYNC_PREAMBLE
} from '../../lib/core/sync/framedSyncContract.js';
import {
  encodeFrameHeader,
  encodeFramedSyncPreamble
} from '../../lib/core/sync/framedSyncFraming.js';
import { FramedSyncPayloadBudget } from '../../lib/core/sync/framedSyncPayloadBudget.js';
import { appendDiagnosticLog } from '../diagnostics/diagnosticLog.js';

import {
  FRAMED_SYNC_BODY_SHA256_HEADER,
  FRAMED_SYNC_CONTENT_TYPE,
  framedSyncPathWithIdentity,
  handleCompanionLanFramedSyncPost
} from './companionLanFramedSyncPost.js';
import { observeSlowRequest } from './companionLanRequestTiming.js';
import type { authenticateCompanionRequest } from './companionRequestAuth.js';
import type { FramedSyncWireFrame } from './desktopFramedSyncStream.js';

vi.mock('../diagnostics/diagnosticLog.js', () => ({ appendDiagnosticLog: vi.fn(async () => undefined) }));

const diagnostics = vi.hoisted(() => ({ append: vi.fn() }));
vi.mock('../diagnostics/mainProcessDiagnostics.js', () => ({
  appendMainProcessDiagnosticLog: diagnostics.append
}));

const servers: http.Server[] = [];
const preamble = encodeFramedSyncPreamble({
  compression: 'none', contextId: new Uint8Array(32), contextKind: 'session',
  noncePrefix: new Uint8Array(4), sessionId: new Uint8Array(16), startingSequence: 0n
});
const header = encodeFrameHeader({ ciphertextBytes: 3, flags: 0, frameType: 1, sequence: 0n });
const binaryBody = Buffer.concat([Buffer.from(preamble), Buffer.from(header), Buffer.from([0, 255, 7])]);

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  diagnostics.append.mockClear();
  vi.restoreAllMocks();
  vi.mocked(appendDiagnosticLog).mockClear();
});

async function startHandler(authenticate: typeof authenticateCompanionRequest,
  capture: (value: unknown) => void,
  fault?: FramedSyncPayloadBudget, slowClock = false) {
  const server = http.createServer((request, response) => {
    const clock = slowClock ? vi.spyOn(performance, 'now').mockReturnValue(performance.now() - 300) : undefined;
    observeSlowRequest(request, response);
    clock?.mockRestore();
    if (fault) {
      const writeHead = response.writeHead;
      response.writeHead = function (...args: [number,
        (string | http.OutgoingHttpHeaders | http.OutgoingHttpHeader[])?,
        (http.OutgoingHttpHeaders | http.OutgoingHttpHeader[])?]) {
        const result = Reflect.apply(writeHead, this, args);
        if (args[0] === 200) fault.close();
        return result;
      };
    }
    void handleCompanionLanFramedSyncPost({
      authenticate,
      payloadBudget: fault,
      localIdentity: { deviceId: 'desktop-b', libraryEpoch: 'epoch-b' },
      onStream: async ({ context, stream }) => {
        capture(context);
        const frames: FramedSyncWireFrame[] = [];
        for await (const frame of stream.frames) frames.push(frame);
        async function* replyFrames() { for (const frame of frames) yield frame; }
        return { frames: replyFrames(), preamble: stream.preamble };
      },
      request,
      response
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('test_server_address_invalid');
  return `http://127.0.0.1:${address.port}`;
}

function requestHeaders(body: Uint8Array = binaryBody) {
  return {
    'content-type': FRAMED_SYNC_CONTENT_TYPE,
    [FRAMED_SYNC_BODY_SHA256_HEADER]: createHash('sha256').update(body).digest('hex'),
    'x-sync-group-id': 'group-a'
  };
}

const requestPath = framedSyncPathWithIdentity({
  initiatorDeviceId: 'device-a', initiatorLibraryEpoch: 'epoch-a',
  responderDeviceId: 'desktop-b', responderLibraryEpoch: 'epoch-b'
});

describe('companion LAN framed sync POST', () => {
  it('passes authenticated HTTP identities and returns exact binary frames', async () => {
    const authenticate = vi.fn<typeof authenticateCompanionRequest>(() => ({
      device_id: 'device-a', device_name: 'Device A', ok: true, unresolved: false, wire_device_id: 'device-a'
    }));
    let context: unknown;
    const origin = await startHandler(authenticate, (value) => { context = value; });
    const response = await fetch(`${origin}${requestPath}`, {
      body: binaryBody, headers: requestHeaders(), method: 'POST'
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe(FRAMED_SYNC_CONTENT_TYPE);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(binaryBody);
    expect(diagnostics.append).not.toHaveBeenCalled();
    expect(authenticate).toHaveBeenCalledWith(expect.objectContaining({ requireMemberState: true }));
    expect(context).toEqual({
      groupId: 'group-a', initiatorDeviceId: 'device-a', initiatorLibraryEpoch: 'epoch-a',
      protocolVersion: 29, responderDeviceId: 'desktop-b', responderLibraryEpoch: 'epoch-b'
    });
  });

  it.each([
    ['truncated', binaryBody.subarray(0, -1), 400, 'framed_sync_frame_body_truncated'],
    ['oversized', oversizedStream(), 413, 'wire_frame_limit_exceeded']
  ])('rejects a %s framed body', async (_name, body, status, error) => {
    const authenticate: typeof authenticateCompanionRequest = () => ({
      device_id: 'device-a', device_name: 'Device A', ok: true, unresolved: false, wire_device_id: 'device-a'
    });
    const origin = await startHandler(authenticate, () => {});
    const response = await fetch(`${origin}${requestPath}`, {
      body, headers: requestHeaders(body), method: 'POST'
    });
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({ error });
  });

  it('rejects a signed declaration with different actual bytes before frame dispatch', async () => {
    const authenticate: typeof authenticateCompanionRequest = () => ({
      device_id: 'device-a', device_name: 'Device A', ok: true, unresolved: false, wire_device_id: 'device-a'
    });
    const dispatched = vi.fn();
    const origin = await startHandler(authenticate, dispatched);
    const body = Buffer.from(binaryBody);
    body[body.length - 1] = body[body.length - 1]! ^ 1;
    const response = await fetch(`${origin}${requestPath}`, {
      body, headers: requestHeaders(), method: 'POST'
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'invalid_signature' });
    expect(dispatched).not.toHaveBeenCalled();
  });
});

it('records the original failure when a response closes before its first bytes', async () => {
  const budget = new FramedSyncPayloadBudget();
  const origin = await startHandler(() => ({
    device_id: 'device-a', device_name: 'Device A', ok: true, unresolved: false, wire_device_id: 'device-a'
  }), () => {}, budget);
  await expect(fetch(`${origin}${requestPath}`, {
    body: binaryBody, headers: requestHeaders(), method: 'POST'
  })).rejects.toThrow();
  await vi.waitFor(() => expect(diagnostics.append).toHaveBeenCalledExactlyOnceWith(
    'companion_framed_response_failed', {
      error: expect.objectContaining({ message: 'framed_sync_payload_budget_closed' })
    }));
});

function oversizedStream() {
  const oversizedHeader = new Uint8Array(FRAMED_SYNC_PREAMBLE.frameHeaderBytes);
  const view = new DataView(oversizedHeader.buffer);
  view.setUint32(0, FRAMED_SYNC_LIMITS.maxCiphertextBodyBytes + 1);
  view.setUint16(12, 1);
  return Buffer.concat([Buffer.from(preamble), Buffer.from(oversizedHeader)]);
}

it('records HTTP stages while preserving exact authenticated binary response bytes', async () => {
  const origin = await startHandler(() => ({
    device_id: 'device-a', device_name: 'Device A', ok: true, unresolved: false, wire_device_id: 'device-a'
  }), () => {}, undefined, true);
  const response = await fetch(`${origin}${requestPath}`, {
    body: binaryBody, headers: requestHeaders(), method: 'POST'
  });
  expect(response.status).toBe(200);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(binaryBody);
  await vi.waitFor(() => expect(appendDiagnosticLog).toHaveBeenCalledWith(expect.objectContaining({
    event: 'companion_lan_slow_request', payload: expect.objectContaining({
      bodyTimings: expect.objectContaining({
        budget_wait: expect.objectContaining({ calls: expect.any(Number), durationMs: expect.any(Number) }),
        source_read: expect.objectContaining({ calls: expect.any(Number), durationMs: expect.any(Number) }),
        file_write: expect.objectContaining({ calls: expect.any(Number), durationMs: expect.any(Number) }),
        hash: expect.objectContaining({ calls: expect.any(Number), durationMs: expect.any(Number) })
      }),
      httpPhases: expect.arrayContaining([
        expect.objectContaining({ phase: 'body_verification', completed: true }),
        expect.objectContaining({ phase: 'request_decode', completed: true }),
        expect.objectContaining({ phase: 'business_handler', completed: true }),
        expect.objectContaining({ phase: 'response_spool_inclusive', completed: true }),
        expect.objectContaining({ phase: 'response_send', completed: false })
      ])
    })
  })));
});
