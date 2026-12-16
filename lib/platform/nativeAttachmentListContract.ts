import { NATIVE_COMMANDS } from './nativeCommands.js';

/** One attachment file in use by at least one live topic (T1008-1). */
export interface NativeUsedAttachment {
  storage_key: string;
  kind: 'pdf' | 'image';
  name: string;
  size_bytes: number;
  /** A PDF that is already a compressed copy: compressing its images again would only lose quality. */
  already_compressed: boolean;
  /** Every live topic that uses the file; path runs from the top-level folder down to the topic itself. */
  topics: { node_id: string; path: string[] }[];
}

export type NativeApplyAttachmentCompressionResult =
  | { status: 'applied'; original_path: string; storage_key: string }
  /** editing: a topic using the file is open in an editor, so the file is left for later. */
  | { status: 'changed' | 'editing' | 'invalid' | 'missing_file' };

export type NativeAttachmentListCommandMap = {
  [NATIVE_COMMANDS.openAttachmentFile]: {
    args: { storage_key: string; in_trash: boolean };
    result: { status: 'opened' | 'failed' | 'invalid' | 'missing_file' };
  };
  [NATIVE_COMMANDS.applyAttachmentPdfCompression]: {
    args: { storage_key: string; bytes: Uint8Array; original_folder: 'en' | 'zh' };
    result: NativeApplyAttachmentCompressionResult;
  };
  [NATIVE_COMMANDS.applyAttachmentImageCompression]: {
    args: { storage_key: string; bytes: Uint8Array; original_folder: 'en' | 'zh' };
    result: NativeApplyAttachmentCompressionResult;
  };
  [NATIVE_COMMANDS.listUsedAttachments]: { args: undefined; result: NativeUsedAttachment[] };
};
