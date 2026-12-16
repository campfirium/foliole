import { NATIVE_COMMANDS } from './nativeCommands.js';

export type PdfCompressOriginalFolder = 'en' | 'zh';

export type NativeNodePdfCompressionSource =
  | {
      status: 'ready';
      /** null while the page text is not indexed yet. */
      has_indexed_text: boolean | null;
      has_original_backup: boolean;
      highlight_count: number;
      name: string;
      size_bytes: number;
      storage_key: string;
    }
  | { status: 'not_found' | 'missing_file' };

export type NativeApplyNodePdfCompressionResult =
  | {
      status: 'applied';
      /** null when the topic was already compressed: Downloads keeps the earlier true original instead. */
      original_path: string | null;
      storage_key: string;
    }
  | { status: 'changed' | 'invalid' | 'missing_file' };

export type NativeRestoreNodePdfOriginalResult = {
  status: 'restored' | 'cancelled' | 'changed' | 'hash_mismatch' | 'missing_file' | 'not_found';
};

export type NativePdfCompressCommandMap = {
  [NATIVE_COMMANDS.loadNodePdfCompressionSource]: {
    args: { node_id: string };
    result: NativeNodePdfCompressionSource;
  };
  [NATIVE_COMMANDS.applyNodePdfCompression]: {
    args: { node_id: string; expected_storage_key: string; bytes: Uint8Array; original_folder: PdfCompressOriginalFolder };
    result: NativeApplyNodePdfCompressionResult;
  };
  [NATIVE_COMMANDS.restoreNodePdfOriginal]: {
    args: { node_id: string };
    result: NativeRestoreNodePdfOriginalResult;
  };
};
