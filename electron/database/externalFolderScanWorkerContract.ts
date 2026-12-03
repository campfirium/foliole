import type { ExternalFolderScanProgress, ExternalFolderScanResult, ScannedDocument } from './externalFolderScan.js';

export type ExternalFolderScanWorkerMessage =
  | { documents: ScannedDocument[]; type: 'batch' }
  | { message: string; type: 'error' }
  | { progress: ExternalFolderScanProgress; type: 'progress' }
  | { result: ExternalFolderScanResult; type: 'result' };

export const EXTERNAL_FOLDER_SCAN_CONTINUE = 'continue';
