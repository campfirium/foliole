import { NATIVE_COMMANDS } from './nativeCommands.js';

/** One attachment file in use by at least one live topic (T1008-1). */
export interface NativeUsedAttachment {
  storage_key: string;
  kind: 'pdf' | 'image';
  name: string;
  size_bytes: number;
  /** Every live topic that uses the file; path runs from the top-level folder down to the topic itself. */
  topics: { node_id: string; path: string[] }[];
}

export type NativeAttachmentListCommandMap = {
  [NATIVE_COMMANDS.listUsedAttachments]: { args: undefined; result: NativeUsedAttachment[] };
};
