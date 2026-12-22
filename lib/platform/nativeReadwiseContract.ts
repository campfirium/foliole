export interface NativeReadwiseDetectionSample {
  excerpt: string;
  highlightText: string;
  matched: boolean;
  sourceName: string;
}

export interface NativeReadwiseBookEpubProgressEvent {
  detail: string;
  node_id: string;
  operation_id?: string;
  phase: 'getting_original' | 'downloading_epub' | 'reading_epub' |
    'locating_highlights' | 'saving' | 'importing_epub' | 'placing_highlights' | 'completed' | 'failed';
  progress: number;
}

export interface NativeReadwiseOriginalEpubActionState {
  node_id: string;
  status: 'not_applicable' | 'ready' | 'reconnect_required' | 'running' | 'source_inactive';
}

interface NativeReadwiseOriginalFileResult {
  error_code?: string | null;
  node_id: string;
  status: 'completed' | 'failed' | 'not_applicable' | 'source_inactive';
}

export type NativeReadwisePdfOriginalActionState = NativeReadwiseOriginalEpubActionState;
export type NativeReadwiseOriginalEpubResult =
  | NativeReadwiseOriginalFileResult
  | { error_code?: never; node_id: string; status: 'cancelled' };
export type NativeReadwisePdfOriginalResult = NativeReadwiseOriginalFileResult;

export type NativeReadwiseOriginalEpubExportResult =
  | { node_id: string; path: string; status: 'saved' }
  | { error_code?: string; node_id: string; path: null; status: 'cancelled' | 'failed' | 'not_applicable' | 'source_inactive' };

export interface NativeReadwiseSourceResyncActionState {
  body_authority: 'original_epub' | 'reader_html' | null;
  category: string | null;
  node_id: string;
  status: 'not_applicable' | 'ready' | 'reconnect_required' | 'running' | 'source_inactive';
}

export interface NativeReadwiseSourceResyncResult {
  error_code?: string | null;
  node_id: string;
  status: 'completed' | 'failed' | 'not_applicable' | 'source_inactive';
}
