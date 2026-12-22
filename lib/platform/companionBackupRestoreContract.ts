import type { CompanionRestoreCandidateSummary } from '../core/database/companionRestoreCandidate.js';

export type CompanionBackupRestoreSource = 'zip' | 'folder';

export type CompanionBackupRestoreStageResult =
  | { cancelled: true }
  | {
    cancelled: false;
    /** Capacitor SQLite database name of the staged copy. */
    database: string;
    sourceLabel: string;
    storageKeys: string[];
    skippedFiles: number;
    damagedFiles: number;
  };

export interface CompanionBackupRestorePort {
  stage(input: { source: CompanionBackupRestoreSource }): Promise<CompanionBackupRestoreStageResult>;
  /** Clear staging and leave it ready for a new library, which the caller creates under the returned name. */
  stageEmpty(): Promise<{ database: string }>;
  cancel(): Promise<void>;
  discard(): Promise<void>;
  /** Replace the library with the staged candidate, keeping the replaced one as the previous library. */
  commit(): Promise<void>;
  /** Put the previous library back; the library it replaces becomes the previous one. */
  revert(): Promise<void>;
  /** `bytes` is the space the previous library takes on this phone. */
  previous(): Promise<{ exists: boolean; savedAt: string | null; bytes?: number }>;
  /** Delete the previous library for good; it can no longer be put back. */
  deletePrevious(): Promise<void>;
  addListener(event: 'restoreProgress', listener: (event: { bytes: number; files: number }) => void):
    Promise<{ remove(): Promise<void> }>;
}

export interface CompanionBackupRestoreSummary extends CompanionRestoreCandidateSummary {
  sourceLabel: string;
  skippedFiles: number;
  damagedFiles: number;
}

export type CompanionBackupRestoreStaged = { cancelled: true } | { cancelled: false; summary: CompanionBackupRestoreSummary };
