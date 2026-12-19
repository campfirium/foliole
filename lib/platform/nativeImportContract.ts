import type { NativeImportHighlightPolicy } from './nativeKeepImportContract.js';
import type { NativeReadwiseApiPreviewFields, NativeReadwiseApiRunFields, NativeReadwiseSyncPreviewDestination } from './nativeReadwiseApiImportContract.js';
export type NativeImportNodeTitleStrategy = 'file_name' | 'heading';
export type NativeDirectoryImportSourceAdapter = 'external_directory' | 'foliole_managed_inbox_folder';
export type NativeManagedInboxConsumePolicy = 'archive' | 'clear';
export type NativeDirectoryImportConsumePolicy = 'archive' | 'clear' | 'keep';

export interface NativeTextImportArgs {
  file_path?: string;
  epub_split_depth?: import('../core/import/epub/epubSplitDepth.js').EpubSplitDepth;
  highlight_policy?: NativeImportHighlightPolicy;
  sequential_reading_mode?: 'free' | 'sequential';
  target_parent_node_id?: string;
  title_strategy?: NativeImportNodeTitleStrategy;
  /**
   * For the clipboard import: instead of reading the clipboard, download this paper's PDF, whatever its size. Sent
   * after a link was saved because the PDF passed the prompt size and the user chose to download it.
   */
  web_link_pdf_url?: string;
}
export interface NativeDirectoryImportArgs extends NativeTextImportArgs {
  directory_path?: string;
  consume_policy?: NativeManagedInboxConsumePolicy;
  source_adapter?: NativeDirectoryImportSourceAdapter;
}

export type NativeReadwiseSyncPreviewHighlightType = 'with_highlights' | 'without_highlights';
export type NativeReadwiseSyncPreviewHighlightStatus = 'highlight_only' | 'unparsed' | NativeReadwiseSyncPreviewHighlightType;
export type NativeReadwiseSyncPreviewSourceKind = 'article' | 'articles' | 'books' | 'email' | 'epub' | 'pdf' | 'podcasts' | 'rss' | 'tweet' | 'tweets' | 'video';
export type NativeReadwiseSyncPreviewStatus = 'blocked_deleted' | 'failed' | 'new' | 'off' | 'unchanged' | 'unparsed' | 'updated';

export interface NativeReadwiseImportRunProgressEvent {
  currentSourcePath?: string | null;
  highlightProcessedCount?: number;
  highlightTotalCount?: number;
  importWriteElapsedMs?: number;
  indexFailedCount?: number;
  indexElapsedMs?: number;
  indexPendingCount?: number;
  indexProcessedCount?: number;
  indexTotalCount?: number;
  phase?: 'fetching' | 'indexing' | 'merging' | 'scanning' | 'writing' | 'source_completed';
  processedCount: number;
  sourceProcessedCount?: number;
  sourceTotalCount?: number;
  status: 'cancelled' | 'running' | 'completed' | 'failed';
  totalCount: number;
}

export interface NativeReadwiseImportRunFailedSource {
  reason: string;
  source_kind: NativeReadwiseSyncPreviewSourceKind;
  source_path: string;
}

export interface NativeReadwiseSyncPreviewEntry {
  blocked_location?: 'trash' | 'removed';
  destination: NativeReadwiseSyncPreviewDestination;
  detail: string | null;
  detected_highlight_count: number;
  highlight_status?: NativeReadwiseSyncPreviewHighlightStatus;
  highlight_type: NativeReadwiseSyncPreviewHighlightType;
  open_path?: string | null;
  remote_document_id?: string;
  source_kind: NativeReadwiseSyncPreviewSourceKind;
  source_path: string;
  status: NativeReadwiseSyncPreviewStatus;
}

export interface NativeReadwiseSyncPreviewResult extends NativeReadwiseApiPreviewFields {
  active_count: number;
  blocked_count: number;
  entries: NativeReadwiseSyncPreviewEntry[];
  external_count: number;
  failed_count: number;
  inbox_count: number;
  off_count: number;
  previewed_at: string;
  readwise_root_path: string;
  trash_count: number;
  total_count: number;
  removed_count: number;
  with_highlights_count: number;
  without_highlights_count: number;
  write_count: number;
}

export interface NativeReadwiseImportRunResult extends NativeReadwiseApiRunFields {
  workspace_scope?: import('../core/database/workspaceSnapshotRefresh.js').WorkspaceRefreshScope;
  library_scope?: string;
  completed_at: string;
  entry_count?: number;
  failed_count: number;
  failed_sources?: NativeReadwiseImportRunFailedSource[];
  imported_count?: number;
  source_count: number;
  skipped_count?: number;
  status: 'cancelled' | 'completed' | 'failed' | 'paused';
}

export type NativeReadwiseCleanupAction = 'delete' | 'keep';
export interface NativeReadwiseCleanupEntry {
  action: NativeReadwiseCleanupAction;
  node_id: string;
  reason: string;
  rule_id: string;
  source_path: string;
  title: string;
}

export interface NativeReadwiseCleanupPreviewResult {
  delete_count: number;
  entries: NativeReadwiseCleanupEntry[];
  external_document_count: number;
  external_folder_count: number;
  keep_count: number;
  previewed_at: string;
  tracking_only_count: number;
  total_count: number;
}

export interface NativeReadwiseCleanupRunResult extends NativeReadwiseCleanupPreviewResult {
  cleaned_at: string;
  deleted_count: number;
  detached_count: number;
  external_deleted_count: number;
  status: 'completed';
}

export interface NativeImportedTextFile {
  epub_outlines?: import('../core/import/epub/epubSplitDepth.js').EpubSplitOutline[];
  file_name: string;
  file_path: string;
  content: string;
  kind: 'epub' | 'html' | 'markdown' | 'pdf' | 'text';
}

export interface NativeSkippedImportImages {
  source_name: string;
  /** The images could not be read from a single file, so packing them with it would help. */
  suggest_package: boolean;
  images: import('../core/import/importImagePolicy.js').SkippedImportImage[];
}

/**
 * What a single copied or shared link fell back to: a plain link note instead of an imported article; for
 * `paper_pdf`, the PDF of an arXiv paper that has no web version; for `rule_missed`, the article the automatic
 * detection found because the site's custom rule found nothing; for `existing` and `restored`, the Topic
 * that already held the page, opened instead of importing it again.
 */
export interface NativeWebLinkFallback {
  reason: 'blocked' | 'existing' | 'no_article' | 'not_web_page' | 'paper_pdf' | 'restored' | 'rule_missed' |
    'too_large' | 'unreachable';
  status?: number;
  /** For `too_large`: the PDF's size when the server gave it, else null. */
  bytes?: number | null;
  /** The link: for `too_large`, to download its PDF once the user agrees; otherwise to fix how its page is read. */
  url?: string;
}

export interface NativeTextImportResult {
  skipped_images?: NativeSkippedImportImages[];
  /** Present when a single link could not be imported as an article; see `NativeWebLinkFallback`. */
  web_link_fallback?: NativeWebLinkFallback;
  import_id: string;
  provider: 'desktop_text_file';
  source_name: string;
  source_locator: string;
  source_kind: 'epub' | 'html' | 'markdown' | 'pdf' | 'text';
  source_fingerprint: string;
  content_fingerprint: string;
  duplicate_semantic: 'new' | 'updated' | 'duplicate';
  result_status: 'imported' | 'degraded' | 'failed';
  imported_at: string;
  node_id: string | null;
  node_mutation_patch?: import('./nativeNodeMutationContract.js').NativeNodeMutationPatchResult | null;
  degraded_reason: string | null;
  failure_reason: string | null;
}

export interface NativeDirectoryImportEntry extends NativeTextImportResult {
  adapter: 'html_directory' | 'markdown_directory' | 'obsidian_vault' | 'text_directory';
}

export interface NativeDirectoryImportResult {
  archive_root_path: string | null;
  consume_policy: NativeDirectoryImportConsumePolicy;
  consumed_count: number;
  root_path: string;
  source_adapter: NativeDirectoryImportSourceAdapter;
  discovered_count: number;
  imported_count: number;
  failed_count: number;
  entries: NativeDirectoryImportEntry[];
  node_mutation_patch?: import('./nativeNodeMutationContract.js').NativeNodeMutationPatchResult | null;
}

export type NativeDevReimportCurrentTopicSourceResult =
  | { detail: string | null; node_id: string; reimported_at: string; status: 'reimported' }
  | { detail: string; node_id: string | null; reimported_at: string; status: 'failed' | 'unavailable' };

export interface NativeImportOverview {
  latest_failure: NativeTextImportResult | null;
  latest_result: NativeTextImportResult | null;
  recent_runs: NativeTextImportResult[];
}

export interface NativePdfImportInventoryItem {
  last_imported_at: string;
  latest_node_id: string | null;
  node_status: 'deleted' | 'generated' | 'missing';
  pdf_index_status: 'failed' | 'indexing' | 'pending' | 'ready' | null;
  pdf_indexed_at: string | null;
  source_fingerprint: string;
  source_locator: string;
  source_name: string;
}

export interface NativePdfImportsInventory {
  items: NativePdfImportInventoryItem[];
  scanned_at: string;
}

export type { NativeKeepImportItemDetails, NativeNodeImportSource, NativeNodeSourceDetails } from './nativeNodeSourceContract.js';

export interface NativeNodeSourceUpdatePreview {
  checked_at: string;
  current_highlight_count: number;
  current_content: string;
  source_node_id: string;
  updated_highlight_count: number;
  updated_content: string;
}
