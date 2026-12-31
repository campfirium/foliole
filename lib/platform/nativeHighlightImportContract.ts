import { NATIVE_COMMANDS } from './nativeCommands.js';

export interface NativeHighlightImportBook {
  author: string | null;
  highlight_count: number;
  limit_reached_count: number;
  title: string;
}

export interface NativeHighlightImportSource {
  books: NativeHighlightImportBook[];
  file_name: string;
  /** Entries whose text the publisher's copy limit kept out of the file. */
  /** Names the file held by the main process until it is imported, released or replaced by another. */
  source_id: string;
  /** The only book whose title is the topic's own; null leaves the choice to the user. */
  suggested_book_index: number | null;
}

export type NativeHighlightImportPick =
  | { source: NativeHighlightImportSource; status: 'ready' }
  | { status: 'cancelled' | 'not_clippings' | 'target_unsupported' };

export interface NativeHighlightImportPreview {
  already_imported_count: number;
  body_hash: string;
  kept_note_count: number;
  note_count: number;
  placed_count: number;
  same_place_count: number;
  trashed_count: number;
  unplaced_count: number;
}

export type NativeHighlightImportPreviewResult =
  | { preview: NativeHighlightImportPreview; status: 'ready' }
  | { status: 'source_released' | 'target_unsupported' };

export type NativeHighlightImportRunResult =
  | { added_count: number; note_count: number; status: 'imported'; too_long_count: number; unplaced_count: number }
  | { status: 'source_released' | 'target_changed' };

export type NativeHighlightImportCommandMap = {
  [NATIVE_COMMANDS.loadHighlightImportActionState]: { args: { node_id: string }; result: { available: boolean } };
  [NATIVE_COMMANDS.pickHighlightImportSource]: { args: { node_id: string }; result: NativeHighlightImportPick };
  [NATIVE_COMMANDS.previewHighlightImport]: {
    args: { book_index: number; node_id: string; source_id: string };
    result: NativeHighlightImportPreviewResult;
  };
  [NATIVE_COMMANDS.runHighlightImport]: {
    args: { book_index: number; expected_body_hash: string; include_unplaced: boolean; node_id: string; source_id: string };
    result: NativeHighlightImportRunResult;
  };
  [NATIVE_COMMANDS.releaseHighlightImportSource]: { args: { source_id: string }; result: null };
};
