// @vitest-environment node
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { ProtocolPayloadCase as PayloadCase } from './framedSyncReceiver.js';
import schema from './generated/framed-sync-v29-schema.json' with { type: 'json' };

type Codec = typeof import('./framedSyncProtocolCodec.js');
type Projection = typeof import('./framedSyncWireProjection.js');
type Receiver = typeof import('./framedSyncReceiver.js');
type Message = { base64: string; name: string; payload_case: PayloadCase };

let codec: Codec;
let loadFramedSyncRoot: typeof import('./framedSyncStaticCodec.js')['loadFramedSyncRoot'];
let projection: Projection;
let frameTypeForPayload: Receiver['frameTypeForPayload'];
let messages: Message[];

// Phone pages ship without 'unsafe-eval', so nothing may build a function from a string.
beforeAll(async () => {
  messages = (JSON.parse(await readFile(
    path.resolve('lib/core/sync/fixtures/framed-sync-v29-golden.json'), 'utf8'
  )) as { messages: Message[] }).messages;
  vi.resetModules();
  vi.stubGlobal('Function', function forbiddenCodeGeneration() {
    throw new EvalError('Code generation from strings disallowed for this context');
  });
  codec = await import('./framedSyncProtocolCodec.js');
  ({ loadFramedSyncRoot } = await import('./framedSyncStaticCodec.js'));
  projection = await import('./framedSyncWireProjection.js');
  ({ frameTypeForPayload } = await import('./framedSyncReceiver.js'));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('framed sync codec without code generation from strings', () => {
  it('decodes every golden message and re-encodes it byte for byte', () => {
    const type = loadFramedSyncRoot(schema).lookupType('foliole.sync.v22.ProtocolMessage');
    for (const message of messages) {
      const encoded = Uint8Array.from(Buffer.from(message.base64, 'base64'));
      const decoded = codec.decodeAndValidateProtocolMessage(encoded, frameTypeForPayload(message.payload_case));
      expect(decoded.payloadCase, message.name).toBe(message.payload_case);
      expect([...type.encode(type.decode(encoded)).finish()], message.name).toEqual([...encoded]);
    }
  });

  it('encodes, streams and measures facts through the sync entry points', () => {
    const facts = messages.filter((message) => message.payload_case === 'fact');
    expect(facts.length).toBeGreaterThan(0);
    const encoder = codec.createFramedSyncProtocolEncoder();
    for (const message of facts) {
      const golden = [...Buffer.from(message.base64, 'base64')];
      const decoded = codec.decodeAndValidateProtocolMessage(
        Uint8Array.from(golden), frameTypeForPayload('fact')
      );
      const payload = projection.factToWire(projection.wireToFact(decoded.payload));
      expect([...codec.encodeValidatedProtocolMessage('fact', payload)], message.name).toEqual(golden);
      expect([...encoder('fact', payload)], message.name).toEqual(golden);
      expect([...Buffer.concat([...codec.streamValidatedFactProtocolMessage(payload)])], message.name)
        .toEqual(golden);
      expect(codec.validatedFactProtocolByteLength(payload), message.name).toBe(golden.length);
    }
  });
});
