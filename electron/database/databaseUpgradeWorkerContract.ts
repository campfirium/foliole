export interface DatabaseUpgradeWorkerInput {
  assetsDir: string;
  dbPath: string;
  hostName: string;
  /**
   * A restore candidate sits at a temporary path, so it skips repairs bound to the library location;
   * its inline images are converted once it has replaced the library.
   */
  scope: 'library' | 'restore-candidate' | 'restored-library-images' | 'merge-source-images';
  snapshotPath: string | null;
}

export interface DatabaseUpgradeProgress {
  from: number;
  to: number;
  version: number;
  /** Counts materials of the inline image migration instead of schema steps. */
  images?: boolean;
}

export type DatabaseUpgradeWorkerMessage =
  | ({ type: 'progress' } & DatabaseUpgradeProgress)
  | { type: 'result'; ok: true; previousVersion: number }
  | { type: 'result'; ok: false; message: string; retryOnMainThread: boolean };
