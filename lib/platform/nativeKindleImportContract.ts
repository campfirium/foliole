import { NATIVE_COMMANDS } from './nativeCommands.js';

export interface NativeKindleImportBook {
  author: string | null;
  imported_before: boolean;
  /** Names the book in the file held by the main process. */
  index: number;
  new_count: number;
  title: string;
}

export type NativeKindleBookImportList =
  | {
    /** The books that have highlights the library does not have, the most recently read first. */
    books: NativeKindleImportBook[];
    /** No book of this file has ever been imported. */
    first_import: boolean;
    source_id: string;
    status: 'ready';
  }
  | { status: 'not_clippings' | 'nothing_new' };

export interface NativeKindleBookImportResult {
  added_count: number;
  book_count: number;
  failed_titles: string[];
  status: 'finished';
  too_long_count: number;
}

export interface NativeKindleLinkOriginal {
  node_id: string;
  /** The only one with the title of the Kindle book. */
  suggested: boolean;
  title: string;
}

export type NativeKindleLinkPreviewResult =
  | { body_hash: string; matched_count: number; status: 'ready'; title: string; unmatched_count: number }
  | { status: 'original_unsupported' | 'topic_changed' };

export type NativeKindleLinkRunResult = { status: 'linked'; topic_trashed: boolean } | { status: 'target_changed' };

export type NativeKindleImportCommandMap = {
  [NATIVE_COMMANDS.loadKindleImportBooks]: { args: { file_path: string }; result: NativeKindleBookImportList };
  [NATIVE_COMMANDS.runKindleBookImport]: {
    args: { book_indexes: number[]; source_id: string };
    result: NativeKindleBookImportResult | { status: 'source_released' };
  };
  [NATIVE_COMMANDS.loadKindleLinkActionState]: { args: { node_id: string }; result: { available: boolean } };
  [NATIVE_COMMANDS.listKindleLinkOriginals]: { args: { node_id: string; query: string }; result: NativeKindleLinkOriginal[] };
  [NATIVE_COMMANDS.previewKindleLink]: {
    args: { node_id: string; original_node_id: string };
    result: NativeKindleLinkPreviewResult;
  };
  [NATIVE_COMMANDS.runKindleLink]: {
    args: { expected_body_hash: string; node_id: string; original_node_id: string };
    result: NativeKindleLinkRunResult;
  };
};
