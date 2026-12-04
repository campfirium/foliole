export type NativeExternalFolderScanStage = 'queued' | 'read' | 'traverse';

export interface NativeExternalFolderScan {
  /** Files listed while traversing, changed files read while reading. */
  completed: number;
  folder_id: string;
  stage: NativeExternalFolderScanStage;
  total: number | null;
}

export interface NativeExternalFolderScansChange {
  /** Stored folder state or documents changed, so folder lists are out of date. */
  folders_changed: boolean;
  /** Every scan worth showing; unchanged routine checks are left out. */
  scans: NativeExternalFolderScan[];
}
