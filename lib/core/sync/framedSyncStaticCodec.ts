import protobuf from 'protobufjs';

import { FRAMED_SYNC_STATIC_CODEC } from './generated/framed-sync-v29-codec.js';

type Factory = (scope: Record<string, unknown>) => never;
type TypeCodec = Readonly<{
  ctor(): protobuf.Constructor<object>;
  decode: Factory;
  encode: Factory;
  toObject: Factory;
  verify: Factory;
}>;

const codecs = FRAMED_SYNC_STATIC_CODEC as unknown as Readonly<Record<string, TypeCodec>>;

function messageTypes(namespace: protobuf.NamespaceBase): protobuf.Type[] {
  return namespace.nestedArray.flatMap((child) => [
    ...(child instanceof protobuf.Type ? [child] : []),
    ...(child instanceof protobuf.Namespace || child instanceof protobuf.Type ? messageTypes(child) : [])
  ]);
}

/**
 * protobufjs builds its codecs from strings on first use, which the phone content security policy
 * forbids. Install the same functions, generated ahead of time, before anything can ask for them.
 */
export function loadFramedSyncRoot(schema: protobuf.INamespace) {
  const root = protobuf.Root.fromJSON(schema);
  root.resolveAll();
  for (const type of messageTypes(root)) {
    const codec = codecs[type.fullName];
    if (!codec) throw new Error(`framed_sync_static_codec_missing:${type.fullName}`);
    const types = type.fieldsArray.map((field) => field.resolvedType);
    // Assigning the constructor resets decode, so it goes first.
    type.ctor = codec.ctor();
    const scope = { Reader: protobuf.Reader, Writer: protobuf.Writer, C: type.ctor, types, util: protobuf.util };
    type.encode = codec.encode(scope);
    type.decode = codec.decode(scope);
    type.verify = codec.verify(scope);
    type.toObject = codec.toObject(scope);
  }
  return root;
}
