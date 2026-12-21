import type { NativeExtraBackupProblem } from './nativeBackupContract.js';

export interface NativeResolvedAppPaths {
  app_data_dir: string;
  app_config_dir: string;
  app_cache_dir: string;
  app_log_dir: string;
}

export interface NativePerformanceMemorySnapshot {
  main_process_rss_bytes: number;
}

export interface NativeReadingPositionTraceLogAppendArgs {
  event: string;
  payload?: unknown;
  timestamp: number;
}

export type NativeLibraryPathLocation = 'library_home' | 'assets_dir' | 'inbox' | 'mirror';

export interface NativeLibraryPaths {
  assets_dir: string;
  data_dir: string;
  database_path: string;
  inbox: string;
  library_home: string;
  mirror: string;
  updated_at: string;
}

export interface NativeUpdateLibraryPathSettingArgs {
  confirm_existing_library_home?: boolean;
  location: NativeLibraryPathLocation;
  path: string | null;
}

export interface NativeMirrorOutputRebuildResult {
  queued_article_count: number;
  rebuilt_article_count: number;
  failed_article_count: number;
  pending_article_count: number;
  updated_at: string;
}

export interface NativeMirrorAttachmentLinkRebuildResult {
  scanned_document_count: number;
  rewritten_document_count: number;
  rewritten_link_count: number;
  updated_at: string;
}

export type NativeAttachmentResourceResolution =
  | {
      status: 'ready';
      mime_type: string | null;
      resource_url: string;
    }
  | {
      status: 'not_found';
      resource_url: null;
    }
  | {
      status: 'missing_file';
      mime_type: string | null;
      resource_url: null;
    };

export type NativeCopyAttachmentImageResult =
  | {
      status: 'copied';
    }
  | {
      status: 'not_found' | 'missing_file' | 'invalid_image';
    };

export type NativeExportAttachmentImageResult =
  | {
      status: 'saved';
      path: string;
    }
  | {
      status: 'cancelled';
      path: null;
    }
  | {
      status: 'not_found' | 'missing_file' | 'save_failed';
      path: null;
    };

export type NativeExportNodePdfResult =
  | {
      status: 'saved';
      path: string;
    }
  | {
      status: 'cancelled' | 'not_found' | 'missing_file' | 'save_failed';
      path: null;
    };

export type NativeExportCurrentArticleMirrorResult =
  | {
      status: 'saved';
      path: string;
    }
  | {
      status: 'cancelled';
      path: null;
    }
  | {
      status: 'not_found' | 'save_failed';
      path: null;
    };

export interface NativeClearLinkPanelBrowsingDataResult {
  cleared_at: string;
  status: 'cleared';
}

export type NativeSupportLogAction = 'status' | 'start' | 'stop' | 'reveal';

export type NativeSupportLogState =
  | { phase: 'idle' | 'ready' }
  | { phase: 'recording'; startedAt: number };

export interface NativeCopyDiagnosticReportResult {
  report_text: string;
  status: 'generated';
}

export interface NativeSystemFontCatalog {
  fonts: unknown[];
  monospace_fonts: unknown[];
}

export interface NativeSchedulerCard {
  due: string;
  last_review: string | null;
  state: 0 | 1 | 2 | 3;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
}

export interface NativeReviewGradeArgs {
  request: {
    card: NativeSchedulerCard;
    nodeId?: string;
    desiredRetention?: number;
    enableShortTerm?: boolean;
    rating: 'Again' | 'Hard' | 'Good' | 'Easy';
    now: string;
  };
}

export interface NativeReviewPreviewArgs {
  request: {
    card: NativeSchedulerCard;
    nodeId?: string;
    desiredRetention?: number;
    enableShortTerm?: boolean;
    now: string;
  };
}

export interface NativeReviewGradeResult {
  card: NativeSchedulerCard;
  reviewed_at: string;
}

export interface NativeReviewPreviewResult {
  Again: NativeReviewGradeResult;
  Hard: NativeReviewGradeResult;
  Good: NativeReviewGradeResult;
  Easy: NativeReviewGradeResult;
}

export interface NativeSqliteBackupResult {
  sourcePath: string;
  destinationPath: string;
  totalPages: number;
  remainingPages: number;
  extraBackup: NativeExtraBackupResult;
  sidecarCleanup: {
    deletedCount: number;
    failedCount: number;
    releasedBytes: number;
  };
}

export type NativeExtraBackupResult =
  | {
      status: 'disabled';
      destinationPath: null;
      errorMessage: null;
    }
  | {
      status: 'copied';
      destinationPath: string;
      errorMessage: null;
      /** Set when the file is in place but tidying the location afterwards failed. */
      reason?: NativeExtraBackupProblem;
    }
  | {
      status: 'skipped_same_directory';
      destinationPath: null;
      errorMessage: string;
    }
  | {
      status: 'failed';
      destinationPath: null;
      errorMessage: string;
      reason?: NativeExtraBackupProblem;
    };
export type {
  NativeBackupCleanupStatus,
  NativeBackupRetentionStatus,
  NativeExtraBackupProblem,
  NativeExtraBackupStatus,
  NativeBackupRetentionTier,
  NativeBackupSettingOverride,
  NativeBackupSettings
} from './nativeBackupContract.js';


export interface NativeSqliteBackupEntry {
  fileName: string;
  filePath: string;
  kind: 'manual' | 'automatic' | 'snapshot';
  autoFrequency: 'hourly' | 'daily' | 'weekly' | 'monthly' | null;
  snapshotReason: 'pre-compact' | 'pre-migration' | 'pre-restore' | null;
  sizeBytes: number;
  updatedAt: string;
}

/** Shown once after a restore when the restored library's attachment files are likely not on this computer. */
export type NativeRestoreAttachmentNotice = 'other_computer' | 'empty_folder';

export interface NativeSqliteRestoreResult {
  sourcePath: string;
  targetPath: string;
  totalPages: number;
  remainingPages: number;
  attachmentNotice?: NativeRestoreAttachmentNotice | null;
}
