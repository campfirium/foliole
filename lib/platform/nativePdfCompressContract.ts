import { NATIVE_ATTACHMENT_FILE_COMMANDS as C } from './nativeAttachmentFileCommands.js';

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
      compressed_size_bytes: number;
      original_path: string;
      original_size_bytes: number;
      previous_storage_key: string;
      storage_key: string;
    }
  | { status: 'changed' | 'invalid' | 'missing_file' };

export type NativeRevertNodePdfCompressionResult = { status: 'reverted' | 'changed' | 'invalid' | 'missing_file' };
export type NativeRestoreNodePdfOriginalResult = {
  status: 'restored' | 'cancelled' | 'changed' | 'hash_mismatch' | 'missing_file' | 'not_found';
};

export type NativePdfCompressCommandMap = {
  [C.loadNodePdfCompressionSource]: {
    args: { node_id: string };
    result: NativeNodePdfCompressionSource;
  };
  [C.applyNodePdfCompression]: {
    args: { node_id: string; expected_storage_key: string; bytes_base64: string; original_folder: PdfCompressOriginalFolder };
    result: NativeApplyNodePdfCompressionResult;
  };
  [C.revertNodePdfCompression]: {
    args: { node_id: string; compressed_storage_key: string; original_storage_key: string; original_path: string | null };
    result: NativeRevertNodePdfCompressionResult;
  };
  [C.restoreNodePdfOriginal]: {
    args: { node_id: string };
    result: NativeRestoreNodePdfOriginalResult;
  };
  [C.revealPdfCompressionOriginal]: {
    args: { path: string };
    result: { status: 'revealed' | 'invalid' };
  };
};
