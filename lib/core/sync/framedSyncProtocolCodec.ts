import protobuf from 'protobufjs';

import { dailyFlowTableBeginSchema, dailyFlowTableBatchSchema, dailyFlowTableEndSchema } from './dailyFlowTableContract.js';
import { FRAMED_SYNC_LIMITS } from './framedSyncContract.js';
import { assertDecodedProtocolPayload } from './framedSyncDecodedContract.js';
import { factProtocolByteLength, streamFactProtocolEncoding } from './framedSyncFactEncoding.js';
import {
  assertDecodedPayloadType,
  type ProtocolPayloadCase
} from './framedSyncReceiver.js';
import { loadFramedSyncRoot } from './framedSyncStaticCodec.js';
import schema from './generated/framed-sync-v29-schema.json' with { type: 'json' };

const root = loadFramedSyncRoot(schema as protobuf.INamespace);
const protocolMessage = root.lookupType('foliole.sync.v22.ProtocolMessage');

const PAYLOAD_PROPERTIES = Object.freeze({
  daily_flow_table_begin: 'dailyFlowTableBegin',
  daily_flow_table_batch: 'dailyFlowTableBatch',
  daily_flow_table_end: 'dailyFlowTableEnd',
  blob_chunk: 'blobChunk',
  blob_offer: 'blobOffer',
  difference_request: 'differenceRequest',
  error: 'error',
  fact: 'fact',
  fact_fragment: 'factFragment',
  handshake: 'handshake',
  handshake_acceptance: 'handshakeAcceptance',
  inventory_begin: 'inventoryBegin',
  inventory_chunk: 'inventoryChunk',
  inventory_end: 'inventoryEnd',
  missing_blob_set: 'missingBlobSet',
  round_receipt: 'roundReceipt',
  request_object_header: 'requestObjectHeader',
  request_object_end: 'requestObjectEnd',
  request_object_result: 'requestObjectResult',
  request_batch_end: 'requestBatchEnd',
  request_attachment: 'requestAttachment',
  transfer_header: 'transferHeader',
  transfer_proposal: 'transferProposal',
  transfer_receipt: 'transferReceipt',
  transfer_termination: 'transferTermination',
  transfer_trailer: 'transferTrailer'
} satisfies Record<ProtocolPayloadCase, string>);

const validatedProtocolMessageBrand: unique symbol = Symbol('validatedProtocolMessage');

export type ValidatedProtocolMessage<C extends ProtocolPayloadCase = ProtocolPayloadCase> = Readonly<{
  [validatedProtocolMessageBrand]: true;
  payload: Readonly<Record<string, unknown>>;
  payloadCase: C;
}>;

const decodedInventoryEncodings = new WeakMap<ValidatedProtocolMessage, Uint8Array>();

export function decodedInventoryEncoding(message: ValidatedProtocolMessage) {
  const encoded = decodedInventoryEncodings.get(message);
  if (!encoded) throw new Error('protocol_decoded_inventory_encoding_missing');
  return Uint8Array.from(encoded);
}

const decodedFactEncodings = new WeakMap<ValidatedProtocolMessage, Uint8Array>();

/** Return owned bytes from the successful fact decode, independently of its caller's buffer. */
export function decodedFactEncoding(message: ValidatedProtocolMessage) {
  const encoded = decodedFactEncodings.get(message);
  if (!encoded) throw new Error('protocol_decoded_fact_encoding_missing');
  return Uint8Array.from(encoded);
}

function validated<C extends ProtocolPayloadCase>(
  payloadCase: C,
  payload: unknown
): ValidatedProtocolMessage<C> {
  assertDecodedProtocolPayload(payloadCase, payload);
  return {
    [validatedProtocolMessageBrand]: true,
    payload: payload as Readonly<Record<string, unknown>>,
    payloadCase
  };
}

export function decodeAndValidateProtocolMessage(
  encoded: Uint8Array,
  authenticatedFrameType: number,
  { retainFactEncoding = true } = {}
): ValidatedProtocolMessage {
  const decoded = protocolMessage.toObject(protocolMessage.decode(encoded), {
    arrays: true,
    defaults: true,
    longs: String
  }) as Record<string, unknown>;
  const selected = (Object.entries(PAYLOAD_PROPERTIES) as [ProtocolPayloadCase, string][])
    .filter(([, property]) => decoded[property] !== undefined && decoded[property] !== null);
  if (selected.length !== 1) throw new Error('protocol_payload_case_invalid');
  const [payloadCase, property] = selected[0]!;
  assertDecodedPayloadType(authenticatedFrameType, payloadCase);
  const message = validated(payloadCase, decoded[property]);
  if (retainFactEncoding && payloadCase === 'fact' && encoded.byteLength <= FRAMED_SYNC_LIMITS.maxDecompressedFrameBytes) {
    decodedFactEncodings.set(message, Uint8Array.from(encoded));
  }
  if (payloadCase === 'inventory_chunk') decodedInventoryEncodings.set(message, Uint8Array.from(encoded));
  return message;
}

export function encodeValidatedProtocolMessage(
  payloadCase: ProtocolPayloadCase,
  payload: unknown
) {
  return protocolMessage.encode(protocolValue(payloadCase, payload)).finish();
}

/** Each transfer owns an encoder. Its bytes are borrowed until its next encode. */
export function createFramedSyncProtocolEncoder() {
  const writer: protobuf.Writer = protobuf.Writer.create();
  return (payloadCase: ProtocolPayloadCase, payload: unknown) =>
    protocolMessage.encode(protocolValue(payloadCase, payload), writer.reset()).finish(true);
}

/** Yields standard protobuf bytes without allocating the complete fact encoding. */
export function* streamValidatedFactProtocolMessage(payload: unknown): Generator<Uint8Array> {
  yield* streamFactProtocolEncoding(protocolMessage, protocolValue('fact', payload));
}

export function validatedFactProtocolByteLength(payload: unknown) {
  return factProtocolByteLength(protocolMessage, protocolValue('fact', payload));
}

function protocolValue(payloadCase: ProtocolPayloadCase, payload: unknown) {
  if (payloadCase === 'daily_flow_table_begin') payload = dailyFlowTableBeginSchema.parse(payload);
  if (payloadCase === 'daily_flow_table_batch') payload = dailyFlowTableBatchSchema.parse(payload);
  if (payloadCase === 'daily_flow_table_end') payload = dailyFlowTableEndSchema.parse(payload);
  validated(payloadCase, payload);
  const value = { [PAYLOAD_PROPERTIES[payloadCase]]: payload };
  const error = protocolMessage.verify(value);
  if (error) throw new Error(`protocol_encode_invalid:${error}`);
  return protocolMessage.create(value);
}
